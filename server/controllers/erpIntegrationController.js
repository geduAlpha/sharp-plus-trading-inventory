const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const RawMaterial = require('../models/RawMaterial');
const StockTransaction = require('../models/StockTransaction');
const SalesRecord = require('../models/SalesRecord');
const SalesClosing = require('../models/SalesClosing');
const Purchase = require('../models/Purchase');
const AuditLog = require('../models/AuditLog');
const Setting = require('../models/Setting');
const {
  ApiKey,
  WebhookEndpoint,
  RemoteErpConnection,
  IntegrationLog,
} = require('../models/ErpIntegration');
const { hashApiKey } = require('../middleware/apiKeyAuthMiddleware');
const { deliverToEndpoint } = require('../utils/webhookDispatcher');
const {
  normalizeRemoteBaseUrl,
  buildRemoteHeaders,
  joinUrl,
  performDirectHandshakeAndSync,
  pullAndSyncFromRemoteErp,
} = require('../utils/erpAutoSyncScheduler');
const {
  buildRangeFilter,
  parseDateBoundary,
  getClientTimezoneOffset,
  formatLocalDate,
} = require('../utils/dateRangeHelper');

// ── Shared Helpers ────────────────────────────────────────────────────────────

const escapeCsv = (val) => {
  if (val === null || val === undefined) return '';
  let str = String(val);
  if (/^[=+\-@]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
};

const toCsv = (headers, rows) => {
  const headerLine = headers.map((h) => escapeCsv(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsv(typeof h.get === 'function' ? h.get(row) : row[h.key])).join(',')
  );
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
};

const sendFormatted = (res, format, filename, jsonPayload, csvHeaders, csvRows) => {
  if (String(format || '').toLowerCase() === 'csv') {
    const csv = toCsv(csvHeaders, csvRows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csv);
  }
  return res.json(jsonPayload);
};

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(1000, Math.max(1, parseInt(query.limit, 10) || 100));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

const canonicalVt = (t) => {
  const vt = t?.voucherType || (t?.type === 'in' ? 'pos_adjustment' : 'neg_adjustment');
  if (vt === 'psav') return 'pos_adjustment';
  if (vt === 'nsav') return 'neg_adjustment';
  return vt;
};

const classifyVoucherDirection = (vt, type) => {
  if (['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'psav', 'zeroing'].includes(vt)) {
    return 'in';
  }
  if (['disposal', 'neg_adjustment', 'nsav', 'sales_import', 'cash_sale', 'cash_sales', 'credit_sale', 'credit_sales'].includes(vt)) {
    return 'out';
  }
  return type === 'in' ? 'in' : 'out';
};

const classifySaleChannel = (txn) => {
  const vt = String(txn?.voucherType || '').toLowerCase();
  const vNo = String(txn?.voucherNo || '').toUpperCase();
  const ref = String(txn?.reference || '').toUpperCase();
  const pt = String(txn?.paymentType || '').toLowerCase();

  if (vt === 'zeroing') return 'zeroing';
  if (vt.includes('credit') || pt === 'credit' || vNo.startsWith('CRSV') || ref.includes('CRSV')) {
    return 'credit_sale';
  }
  return 'cash_sale';
};

// Headers and URL builder imported from erpAutoSyncScheduler.js

// ═════════════════════════════════════════════════════════════════════════════
// 1. EXTERNAL ERP REST API v1 (/api/external/v1/*)
// ═════════════════════════════════════════════════════════════════════════════

// @desc    Verify external ERP API connectivity & scope permissions
// @route   GET /api/external/v1/ping
const pingExternalApi = asyncHandler(async (req, res) => {
  const setting = await Setting.findOne().select('companyName tradeName tinNumber currency currencySymbol').lean();
  res.json({
    success: true,
    status: 'connected',
    service: 'Sharp Plus Trading & Inventory External ERP Gateway',
    apiVersion: 'v1',
    timestamp: new Date().toISOString(),
    company: {
      id: req.externalCompany?._id || null,
      name: req.externalCompany?.name || setting?.companyName || 'Sharp Plus Trading PLC',
      tradeName: setting?.tradeName || '',
      tinNumber: req.externalTinNumber || req.externalCompany?.tinNumber || setting?.tinNumber || '',
      currency: setting?.currency || 'ETB',
    },
    customerIdentity: {
      tinNumber: req.externalTinNumber || setting?.tinNumber || '',
      companyId: req.externalCompany?._id || req.externalApiKey?.company || null,
      companyName: req.externalCompany?.name || req.externalApiKey?.companyName || setting?.companyName || '',
      apiKeyPrefix: req.externalApiKey?.keyPrefix || '',
      fullAccessGranted: req.externalCompany ? Boolean(req.externalCompany.accessGranted) : true,
    },
    auth: {
      keyName: req.externalApiKey?.name,
      keyPrefix: req.externalApiKey?.keyPrefix,
      scopes: req.externalApiKey?.scopes || [],
    },
  });
});

// @desc    Retrieve real-time & period stock balances for remote ERP
// @route   GET /api/external/v1/stock-balance
const getExternalStockBalance = asyncHandler(async (req, res) => {
  const {
    from,
    to,
    store,
    category,
    itemType,
    code,
    search,
    status,
    updatedSince,
    format,
  } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const tzOffset = getClientTimezoneOffset(req);
  const now = new Date();

  const matFilter = { deletedAt: null, isActive: true };
  if (category && category !== 'all') matFilter.category = category;
  if (itemType && itemType !== 'all') matFilter.itemType = itemType;
  if (code) matFilter.code = { $regex: String(code).trim(), $options: 'i' };
  if (store && store !== 'all') {
    matFilter.$or = [
      { storeLocation: { $regex: new RegExp(`^${String(store).trim()}$`, 'i') } },
      { 'storeBalances.store': { $regex: new RegExp(`^${String(store).trim()}$`, 'i') } },
    ];
  }
  if (updatedSince) {
    const sinceDate = new Date(updatedSince);
    if (!Number.isNaN(sinceDate.getTime())) {
      matFilter.updatedAt = { $gte: sinceDate };
    }
  }
  if (search && String(search).trim()) {
    const rx = { $regex: String(search).trim(), $options: 'i' };
    const searchOr = [{ name: rx }, { code: rx }, { barcode: rx }, { category: rx }];
    if (matFilter.$or) {
      matFilter.$and = [{ $or: matFilter.$or }, { $or: searchOr }];
      delete matFilter.$or;
    } else {
      matFilter.$or = searchOr;
    }
  }

  const allMaterials = await RawMaterial.find(matFilter).sort({ code: 1, name: 1 }).lean();
  const matIds = allMaterials.map((m) => m._id);

  const startDate = from ? parseDateBoundary(from, 'start', tzOffset) : null;
  const endDate = to ? parseDateBoundary(to, 'end', tzOffset) : null;

  // Aggregate movements within period & post-period when date bounds are supplied
  const movementMap = {};
  if (startDate || endDate) {
    const txnQuery = {
      deletedAt: null,
      status: { $nin: ['voided', 'deleted'] },
      isVoided: { $ne: true },
      $or: [{ status: { $in: ['approved', 'posted'] } }, { stockApplied: true }],
    };
    if (startDate) txnQuery.date = { $gte: startDate };
    const txns = await StockTransaction.find(txnQuery).select('date voucherType type material quantity items totalAmount').lean();

    for (const txn of txns) {
      const txnDate = new Date(txn.date);
      const vt = canonicalVt(txn);
      const dir = classifyVoucherDirection(vt, txn.type);
      const lines = txn.items?.length
        ? txn.items
        : [{ material: txn.material, quantity: txn.quantity }];

      for (const line of lines) {
        if (!line.material) continue;
        const mId = String(line.material);
        if (!movementMap[mId]) {
          movementMap[mId] = { qtyIn: 0, qtyOut: 0, postNetChange: 0 };
        }
        const qty = Number(line.quantity || 0);
        if (endDate && txnDate > endDate) {
          movementMap[mId].postNetChange += dir === 'out' ? qty : -qty;
        } else if (!startDate || txnDate >= startDate) {
          if (dir === 'in') movementMap[mId].qtyIn += qty;
          else movementMap[mId].qtyOut += qty;
        }
      }
    }
  }

  const computedRows = [];
  let totalStockValuation = 0;
  let lowStockItems = 0;
  let outOfStockItems = 0;

  for (const m of allMaterials) {
    const mId = String(m._id);
    const mv = movementMap[mId] || { qtyIn: 0, qtyOut: 0, postNetChange: 0 };
    const liveStock = Number(m.currentStock || 0);
    const closingBalance =
      endDate && endDate < now
        ? Number((liveStock + mv.postNetChange).toFixed(4))
        : Number(liveStock.toFixed(4));
    const openingBalance = (startDate || endDate)
      ? Number((closingBalance - mv.qtyIn + mv.qtyOut).toFixed(4))
      : Number((m.openingBalance ?? closingBalance).toFixed(4));

    const unitCost = Number(m.unitCost || 0);
    const stockValuation = Number((Math.max(0, closingBalance) * unitCost).toFixed(2));

    let stockStatus = 'in_stock';
    if (closingBalance <= 0) stockStatus = 'out_of_stock';
    else if (closingBalance <= Number(m.reorderLevel || 0)) stockStatus = 'low_stock';

    if (status && status !== 'all' && stockStatus !== status) continue;

    if (stockStatus === 'out_of_stock') outOfStockItems++;
    else if (stockStatus === 'low_stock') lowStockItems++;
    totalStockValuation += stockValuation;

    computedRows.push({
      id: mId,
      itemCode: m.code || '',
      itemName: m.name,
      category: m.category || 'General',
      itemType: m.itemType || 'Raw Material',
      unit: m.unit || 'pcs',
      barcode: m.barcode || '',
      storeLocation: m.storeLocation || 'Main Store',
      storeBalances: Array.isArray(m.storeBalances) ? m.storeBalances : [],
      openingBalance,
      periodInQty: Number(mv.qtyIn.toFixed(4)),
      periodOutQty: Number(mv.qtyOut.toFixed(4)),
      currentStock: liveStock,
      closingBalance,
      reorderLevel: Number(m.reorderLevel || 0),
      minStock: Number(m.minStock || 0),
      maxStock: Number(m.maxStock || 0),
      unitCost,
      stockValuation,
      status: stockStatus,
      updatedAt: m.updatedAt,
    });
  }

  const totalCount = computedRows.length;
  const pagedRows = String(format || '').toLowerCase() === 'csv'
    ? computedRows
    : computedRows.slice(skip, skip + limit);

  res.setHeader('X-Records-Count', String(pagedRows.length));

  return sendFormatted(
    res,
    format,
    `sharpplus-stock-balance-${formatLocalDate(now, tzOffset)}.csv`,
    {
      success: true,
      generatedAt: now.toISOString(),
      period: { from: from || null, to: to || null },
      summary: {
        totalItems: totalCount,
        lowStockItems,
        outOfStockItems,
        totalStockValuation: Number(totalStockValuation.toFixed(2)),
      },
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
      items: pagedRows,
    },
    [
      { label: 'Item Code', key: 'itemCode' },
      { label: 'Item Name', key: 'itemName' },
      { label: 'Category', key: 'category' },
      { label: 'Unit', key: 'unit' },
      { label: 'Store', key: 'storeLocation' },
      { label: 'Opening Balance', key: 'openingBalance' },
      { label: 'Period In', key: 'periodInQty' },
      { label: 'Period Out', key: 'periodOutQty' },
      { label: 'Current Stock', key: 'currentStock' },
      { label: 'Closing Balance', key: 'closingBalance' },
      { label: 'Unit Cost', key: 'unitCost' },
      { label: 'Stock Valuation', key: 'stockValuation' },
      { label: 'Status', key: 'status' },
      { label: 'Updated At', get: (r) => (r.updatedAt ? new Date(r.updatedAt).toISOString() : '') },
    ],
    pagedRows
  );
});

// @desc    Retrieve normalized stock & sales transactions for remote ERP
// @route   GET /api/external/v1/transactions
const getExternalTransactions = asyncHandler(async (req, res) => {
  const {
    from,
    to,
    voucherType,
    type,
    voucherNo,
    status,
    store,
    itemCode,
    updatedSince,
    format,
  } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const filter = { deletedAt: null };
  if (voucherType && voucherType !== 'all') {
    const vtList = String(voucherType).split(',').map((s) => s.trim()).filter(Boolean);
    filter.voucherType = vtList.length > 1 ? { $in: vtList } : vtList[0];
  }
  if (type && type !== 'all') filter.type = type;
  if (status && status !== 'all') filter.status = status;
  if (voucherNo) filter.voucherNo = { $regex: String(voucherNo).trim(), $options: 'i' };
  if (store && store !== 'all') filter.storeLocation = { $regex: new RegExp(`^${String(store).trim()}$`, 'i') };

  const df = buildRangeFilter(from, to, req);
  if (df) filter.date = df;

  if (updatedSince) {
    const sinceDate = new Date(updatedSince);
    if (!Number.isNaN(sinceDate.getTime())) {
      filter.updatedAt = { $gte: sinceDate };
    }
  }

  if (itemCode && String(itemCode).trim()) {
    const rx = { $regex: String(itemCode).trim(), $options: 'i' };
    filter.$or = [
      { 'items.articleCode': rx },
      { 'items.materialCode': rx },
      { 'items.articleName': rx },
      { 'items.materialName': rx },
    ];
  }

  const total = await StockTransaction.countDocuments(filter);
  const query = StockTransaction.find(filter)
    .populate('material', 'code name unit category')
    .populate('items.material', 'code name unit category')
    .populate('supplier', 'name tin phone')
    .populate('performedBy', 'name role email')
    .populate('checkedBy', 'name role')
    .populate('approvedBy', 'name role')
    .populate('postedBy', 'name role')
    .sort({ date: -1, createdAt: -1 });

  if (String(format || '').toLowerCase() !== 'csv') {
    query.skip(skip).limit(limit);
  } else {
    query.limit(2000);
  }

  const docs = await query.lean();

  const normalized = docs.map((t) => {
    const vt = canonicalVt(t);
    const items = (t.items && t.items.length > 0)
      ? t.items.map((it) => ({
          materialId: it.material?._id || it.material || null,
          articleCode: it.articleCode || it.materialCode || it.material?.code || '',
          articleName: it.articleName || it.materialName || it.material?.name || '',
          uom: it.uom || it.material?.unit || '',
          quantity: Number(it.quantity || 0),
          unitCost: Number(it.unitCost || 0),
          sellingPrice: Number(it.sellingPrice || 0),
          taxAmount: Number(it.taxAmount || 0),
          totalCost: Number(it.totalCost || 0),
          totalRevenue: Number(it.totalRevenue || 0),
          openingBalance: it.openingBalance ?? null,
          stockBalance: it.stockBalance ?? it.remainingStock ?? null,
          storeLocation: it.storeLocation || t.storeLocation || 'Main Store',
        }))
      : (t.material
          ? [{
              materialId: t.material?._id || t.material,
              articleCode: t.material?.code || '',
              articleName: t.material?.name || '',
              uom: t.material?.unit || '',
              quantity: Number(t.quantity || 0),
              unitCost: Number(t.unitCost || 0),
              sellingPrice: 0,
              taxAmount: 0,
              totalCost: Number(t.totalAmount || 0),
              totalRevenue: Number(t.totalRevenue || 0),
              openingBalance: null,
              stockBalance: null,
              storeLocation: t.storeLocation || 'Main Store',
            }]
          : []);

    return {
      id: String(t._id),
      voucherNo: t.voucherNo || '',
      voucherType: vt,
      direction: classifyVoucherDirection(vt, t.type),
      status: t.status || 'pending',
      stockApplied: Boolean(t.stockApplied),
      date: t.date,
      storeLocation: t.storeLocation || 'Main Store',
      reference: t.reference || '',
      fsNo: t.fsNo || '',
      mrc: t.mrc || '',
      paymentType: t.paymentType || 'cash',
      paymentStatus: t.paymentStatus || 'paid',
      subTotal: Number(t.subTotal || 0),
      taxableAmount: Number(t.taxableAmount || 0),
      vatAmount: Number(t.vatAmount || t.taxAmount || 0),
      totalAmount: Number(t.totalAmount || 0),
      totalRevenue: Number(t.totalRevenue || 0),
      amountPaid: Number(t.amountPaid || 0),
      customerName: t.customerName || '',
      customerTin: t.tin || '',
      supplierName: t.supplier?.name || '',
      isZeroed: Boolean(t.isZeroed),
      zeroedRef: t.zeroedRef || '',
      performedBy: t.performedBy?.name || t.employeeName || '',
      checkedBy: t.checkedBy?.name || '',
      approvedBy: t.approvedBy?.name || '',
      postedBy: t.postedBy?.name || '',
      notes: t.notes || t.remark || '',
      itemsCount: items.length,
      items,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  });

  res.setHeader('X-Records-Count', String(normalized.length));

  return sendFormatted(
    res,
    format,
    `sharpplus-transactions-${formatLocalDate(new Date())}.csv`,
    {
      success: true,
      generatedAt: new Date().toISOString(),
      filters: { from: from || null, to: to || null, voucherType: voucherType || 'all', status: status || 'all' },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      transactions: normalized,
    },
    [
      { label: 'Voucher No', key: 'voucherNo' },
      { label: 'Voucher Type', key: 'voucherType' },
      { label: 'Direction', key: 'direction' },
      { label: 'Status', key: 'status' },
      { label: 'Date', get: (r) => (r.date ? new Date(r.date).toISOString() : '') },
      { label: 'Store', key: 'storeLocation' },
      { label: 'FS No', key: 'fsNo' },
      { label: 'MRC', key: 'mrc' },
      { label: 'Payment Type', key: 'paymentType' },
      { label: 'Customer / Supplier', get: (r) => r.customerName || r.supplierName || '' },
      { label: 'Total Amount', key: 'totalAmount' },
      { label: 'Total Revenue', key: 'totalRevenue' },
      { label: 'VAT Amount', key: 'vatAmount' },
      { label: 'Items Count', key: 'itemsCount' },
      { label: 'Prepared By', key: 'performedBy' },
      { label: 'Approved By', key: 'approvedBy' },
    ],
    normalized
  );
});

// @desc    Retrieve Sales Audit Package (Vouchers, Cash/Credit Split, Fiscal FS/MRC, Z-Closings, Security Logs & Anomaly Checks)
// @route   GET /api/external/v1/sales-audit
const getExternalSalesAudit = asyncHandler(async (req, res) => {
  const {
    from,
    to,
    store,
    voucherType,
    voucherNo,
    includeZeroed = 'true',
    includeAuditLogs = 'true',
    updatedSince,
    format,
  } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const salesFilter = {
    deletedAt: null,
    voucherType: { $in: ['cash_sale', 'cash_sales', 'credit_sale', 'credit_sales', 'sales_import', 'zeroing'] },
  };
  if (voucherType && voucherType !== 'all') {
    const list = String(voucherType).split(',').map((s) => s.trim()).filter(Boolean);
    salesFilter.voucherType = list.length > 1 ? { $in: list } : list[0];
  }
  if (String(includeZeroed) === 'false') {
    salesFilter.isZeroed = { $ne: true };
    salesFilter.status = { $ne: 'voided' };
  }
  if (store && store !== 'all') {
    salesFilter.storeLocation = { $regex: new RegExp(`^${String(store).trim()}$`, 'i') };
  }
  if (voucherNo) {
    salesFilter.voucherNo = { $regex: String(voucherNo).trim(), $options: 'i' };
  }
  const df = buildRangeFilter(from, to, req);
  if (df) salesFilter.date = df;
  if (updatedSince) {
    const sinceDate = new Date(updatedSince);
    if (!Number.isNaN(sinceDate.getTime())) {
      salesFilter.updatedAt = { $gte: sinceDate };
    }
  }

  const closingFilter = { deletedAt: null };
  if (df) closingFilter.date = df;
  if (store && store !== 'all') closingFilter.storeLocation = { $regex: new RegExp(`^${String(store).trim()}$`, 'i') };

  const auditFilter = {
    module: { $in: ['sales', 'salesMarketing', 'security', 'stockMovements'] },
  };
  if (df) auditFilter.createdAt = df;

  const [allSalesTxns, salesRecords, salesClosings, auditLogs] = await Promise.all([
    StockTransaction.find(salesFilter)
      .populate('items.material', 'code name unit unitCost')
      .populate('performedBy', 'name role')
      .populate('approvedBy', 'name role')
      .sort({ date: -1, createdAt: -1 })
      .lean(),
    SalesRecord.find(df ? { saleDate: df, deletedAt: null } : { deletedAt: null })
      .select('voucherNo reference source totalRevenue totalCOGS grossProfit profitMargin saleDate stockTransaction lines')
      .lean(),
    SalesClosing.find(closingFilter)
      .select('closingCode date storeLocation deviceName cashierName closedByName status cashSalesCount cashSalesTotal creditSalesCount creditSalesTotal zeroingCount zeroingTotal collectionsTotal totalVat expectedCash actualCashCounted cashVariance isLocked')
      .sort({ date: -1 })
      .lean(),
    String(includeAuditLogs) !== 'false'
      ? AuditLog.find(auditFilter)
          .select('userName userRole action module resourceId details severity createdAt')
          .sort({ createdAt: -1 })
          .limit(200)
          .lean()
      : Promise.resolve([]),
  ]);

  // Build map of SalesRecord COGS/profit by stockTransaction ID
  const cogsByTxnId = new Map();
  for (const sr of salesRecords) {
    if (sr.stockTransaction) {
      cogsByTxnId.set(String(sr.stockTransaction), sr);
    }
  }

  let cashSalesCount = 0;
  let cashSalesTotal = 0;
  let creditSalesCount = 0;
  let creditSalesTotal = 0;
  let creditCollectedTotal = 0;
  let creditOutstandingTotal = 0;
  let zeroingCount = 0;
  let zeroingTotal = 0;
  let voidedCount = 0;
  let totalTaxable = 0;
  let totalVat = 0;
  let totalCOGS = 0;
  let totalGrossProfit = 0;
  let unclosedVouchersCount = 0;

  const fsTracker = new Map();
  const discrepancies = [];

  const auditRows = allSalesTxns.map((txn) => {
    const channel = classifySaleChannel(txn);
    const amount = Number(txn.totalRevenue || txn.totalAmount || 0);
    const vat = Number(txn.vatAmount || txn.taxAmount || 0);
    const taxable = Number(txn.taxableAmount || txn.subTotal || Math.max(0, amount - vat));
    const paid = Number(txn.amountPaid || (channel === 'cash_sale' ? amount : 0));
    const balanceDue = channel === 'credit_sale' ? Math.max(0, amount - paid) : 0;

    const linkedRecord = cogsByTxnId.get(String(txn._id));
    const cogs = Number(linkedRecord?.totalCOGS || 0);
    const grossProfit = Number(linkedRecord?.grossProfit || txn.grossProfit || (amount - cogs));

    const isVoidOrZeroed = txn.status === 'voided' || Boolean(txn.isZeroed);

    if (txn.voucherType === 'zeroing') {
      zeroingCount++;
      zeroingTotal += Math.abs(amount);
    } else if (isVoidOrZeroed) {
      voidedCount++;
    } else {
      if (channel === 'credit_sale') {
        creditSalesCount++;
        creditSalesTotal += amount;
        creditCollectedTotal += paid;
        creditOutstandingTotal += balanceDue;
      } else {
        cashSalesCount++;
        cashSalesTotal += amount;
      }
      totalTaxable += taxable;
      totalVat += vat;
      totalCOGS += cogs;
      totalGrossProfit += grossProfit;
      if (!txn.salesClosingSession) unclosedVouchersCount++;
    }

    // Discrepancy Checks
    if (txn.fsNo && !isVoidOrZeroed) {
      const cleanFs = String(txn.fsNo).trim();
      if (fsTracker.has(cleanFs)) {
        discrepancies.push({
          type: 'DUPLICATE_FS_NUMBER',
          severity: 'high',
          voucherNo: txn.voucherNo,
          detail: `Duplicate FS Number "${cleanFs}" also seen on ${fsTracker.get(cleanFs)}.`,
        });
      } else {
        fsTracker.set(cleanFs, txn.voucherNo);
      }
    }
    if (Array.isArray(txn.items)) {
      txn.items.forEach((it) => {
        const rem = it.remainingStock ?? it.stockBalance ?? it.finalStock;
        if (rem !== null && rem !== undefined && Number(rem) < 0) {
          discrepancies.push({
            type: 'NEGATIVE_STOCK_BALANCE_AFTER_SALE',
            severity: 'medium',
            voucherNo: txn.voucherNo,
            itemCode: it.articleCode || it.materialCode || it.material?.code || '',
            detail: `${it.articleName || it.materialName || 'Item'} dropped to ${rem} after deduction.`,
          });
        }
      });
    }

    return {
      id: String(txn._id),
      voucherNo: txn.voucherNo || '',
      voucherType: txn.voucherType,
      saleChannel: channel,
      status: txn.status,
      isZeroed: Boolean(txn.isZeroed),
      zeroedRef: txn.zeroedRef || '',
      date: txn.date,
      storeLocation: txn.storeLocation || 'Main Store',
      fsNo: txn.fsNo || '',
      mrc: txn.mrc || '',
      customerName: txn.customerName || 'Walk-in Customer',
      customerTin: txn.tin || '',
      taxableAmount: Number(taxable.toFixed(2)),
      vatAmount: Number(vat.toFixed(2)),
      totalRevenue: Number(amount.toFixed(2)),
      amountPaid: Number(paid.toFixed(2)),
      balanceDue: Number(balanceDue.toFixed(2)),
      cogs: Number(cogs.toFixed(2)),
      grossProfit: Number(grossProfit.toFixed(2)),
      isClosedInZReport: Boolean(txn.salesClosingSession),
      performedBy: txn.performedBy?.name || '',
      approvedBy: txn.approvedBy?.name || '',
      items: (txn.items || []).map((it) => ({
        articleCode: it.articleCode || it.materialCode || it.material?.code || '',
        articleName: it.articleName || it.materialName || it.material?.name || '',
        quantity: Number(it.quantity || 0),
        sellingPrice: Number(it.sellingPrice || 0),
        totalRevenue: Number(it.totalRevenue || 0),
        availableStockBefore: it.availableStock ?? it.openingBalance ?? null,
        remainingStockAfter: it.remainingStock ?? it.stockBalance ?? null,
      })),
    };
  });

  // Check Z-Closing Cash Variances
  for (const sc of salesClosings) {
    if (Math.abs(Number(sc.cashVariance || 0)) > 0.01) {
      discrepancies.push({
        type: 'CASH_CLOSING_VARIANCE',
        severity: Math.abs(Number(sc.cashVariance)) > 100 ? 'high' : 'low',
        closingCode: sc.closingCode,
        detail: `Closing ${sc.closingCode} (${sc.storeLocation}) recorded cash variance of ${sc.cashVariance}.`,
      });
    }
  }

  const totalGrossSales = Number((cashSalesTotal + creditSalesTotal).toFixed(2));
  const pagedVouchers = String(format || '').toLowerCase() === 'csv'
    ? auditRows
    : auditRows.slice(skip, skip + limit);

  res.setHeader('X-Records-Count', String(pagedVouchers.length));

  return sendFormatted(
    res,
    format,
    `sharpplus-sales-audit-${formatLocalDate(new Date())}.csv`,
    {
      success: true,
      generatedAt: new Date().toISOString(),
      period: { from: from || null, to: to || null },
      summary: {
        totalVouchers: auditRows.length,
        cashSalesCount,
        cashSalesTotal: Number(cashSalesTotal.toFixed(2)),
        creditSalesCount,
        creditSalesTotal: Number(creditSalesTotal.toFixed(2)),
        creditCollectedTotal: Number(creditCollectedTotal.toFixed(2)),
        creditOutstandingTotal: Number(creditOutstandingTotal.toFixed(2)),
        totalGrossSales,
        totalTaxableAmount: Number(totalTaxable.toFixed(2)),
        totalVatAmount: Number(totalVat.toFixed(2)),
        totalCOGS: Number(totalCOGS.toFixed(2)),
        totalGrossProfit: Number(totalGrossProfit.toFixed(2)),
        zeroingCount,
        zeroingTotal: Number(zeroingTotal.toFixed(2)),
        voidedCount,
        unclosedVouchersCount,
        salesClosingsCount: salesClosings.length,
        discrepanciesCount: discrepancies.length,
      },
      pagination: {
        page,
        limit,
        total: auditRows.length,
        totalPages: Math.max(1, Math.ceil(auditRows.length / limit)),
      },
      vouchers: pagedVouchers,
      salesClosings,
      discrepancies,
      auditLogs,
    },
    [
      { label: 'Voucher No', key: 'voucherNo' },
      { label: 'Channel', key: 'saleChannel' },
      { label: 'Status', key: 'status' },
      { label: 'Date', get: (r) => (r.date ? new Date(r.date).toISOString() : '') },
      { label: 'Store', key: 'storeLocation' },
      { label: 'FS No', key: 'fsNo' },
      { label: 'MRC', key: 'mrc' },
      { label: 'Customer', key: 'customerName' },
      { label: 'Taxable (ETB)', key: 'taxableAmount' },
      { label: 'VAT (ETB)', key: 'vatAmount' },
      { label: 'Total Revenue (ETB)', key: 'totalRevenue' },
      { label: 'Paid (ETB)', key: 'amountPaid' },
      { label: 'Balance Due (ETB)', key: 'balanceDue' },
      { label: 'Closed in Z-Report', key: 'isClosedInZReport' },
    ],
    pagedVouchers
  );
});

// @desc    Retrieve running stock movement ledger (Bin Card) for an item
// @route   GET /api/external/v1/reports/stock-ledger
const getExternalStockLedger = asyncHandler(async (req, res) => {
  const { itemCode, materialId, from, to, store } = req.query;

  let material = null;
  if (materialId) {
    material = await RawMaterial.findOne({ _id: materialId, deletedAt: null }).lean();
  } else if (itemCode) {
    material = await RawMaterial.findOne({
      deletedAt: null,
      $or: [
        { code: { $regex: new RegExp(`^${String(itemCode).trim()}$`, 'i') } },
        { barcode: String(itemCode).trim() },
      ],
    }).lean();
  }

  if (!material) {
    res.status(404);
    throw new Error('Item not found. Provide valid itemCode or materialId.');
  }

  const txnFilter = {
    deletedAt: null,
    status: { $nin: ['voided', 'deleted'] },
    isVoided: { $ne: true },
    $or: [{ material: material._id }, { 'items.material': material._id }],
  };
  if (store && store !== 'all') txnFilter.storeLocation = { $regex: new RegExp(`^${String(store).trim()}$`, 'i') };
  const df = buildRangeFilter(from, to, req);
  if (df) txnFilter.date = df;

  const txns = await StockTransaction.find(txnFilter)
    .populate('performedBy', 'name')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  let runningBalance = Number(material.openingBalance || 0);
  const entries = [];

  for (const txn of txns) {
    const vt = canonicalVt(txn);
    const dir = classifyVoucherDirection(vt, txn.type);
    const matchingLines = (txn.items || []).filter((it) => String(it.material) === String(material._id));
    const qty = matchingLines.length > 0
      ? matchingLines.reduce((s, it) => s + Number(it.quantity || 0), 0)
      : Number(txn.quantity || 0);

    const qtyIn = dir === 'in' ? qty : 0;
    const qtyOut = dir === 'out' ? qty : 0;
    runningBalance = Number((runningBalance + qtyIn - qtyOut).toFixed(4));

    entries.push({
      transactionId: String(txn._id),
      date: txn.date,
      voucherNo: txn.voucherNo,
      voucherType: vt,
      storeLocation: txn.storeLocation || 'Main Store',
      qtyIn,
      qtyOut,
      runningBalance,
      reference: txn.reference || txn.customerName || '',
      performedBy: txn.performedBy?.name || '',
    });
  }

  res.setHeader('X-Records-Count', String(entries.length));
  res.json({
    success: true,
    item: {
      id: String(material._id),
      code: material.code,
      name: material.name,
      unit: material.unit,
      category: material.category,
      currentStock: Number(material.currentStock || 0),
    },
    entriesCount: entries.length,
    ledger: entries,
  });
});

// @desc    Daily consolidated financial & inventory summary for ERP sync
// @route   GET /api/external/v1/reports/daily-summary
const getExternalDailySummary = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const tzOffset = getClientTimezoneOffset(req);
  const targetFrom = from || formatLocalDate(new Date(Date.now() - 6 * 86400000), tzOffset);
  const targetTo = to || formatLocalDate(new Date(), tzOffset);
  const df = buildRangeFilter(targetFrom, targetTo, req);

  const [txns, purchases] = await Promise.all([
    StockTransaction.find({
      date: df,
      deletedAt: null,
      status: { $nin: ['voided', 'deleted'] },
    }).select('date voucherType voucherNo reference type paymentType quantity items totalAmount totalRevenue vatAmount').lean(),
    Purchase.find({
      purchaseDate: df,
      deletedAt: null,
      status: { $nin: ['cancelled', 'voided'] },
    }).select('purchaseDate totalAmount').lean(),
  ]);

  const byDate = {};
  const ensureDay = (dateKey) => {
    if (!byDate[dateKey]) {
      byDate[dateKey] = {
        date: dateKey,
        stockInQty: 0,
        stockOutQty: 0,
        cashSalesTotal: 0,
        creditSalesTotal: 0,
        vatTotal: 0,
        purchasesTotal: 0,
        vouchersCount: 0,
      };
    }
    return byDate[dateKey];
  };

  for (const t of txns) {
    const dk = formatLocalDate(t.date, tzOffset);
    const day = ensureDay(dk);
    day.vouchersCount++;
    const vt = canonicalVt(t);
    const dir = classifyVoucherDirection(vt, t.type);
    const qty = t.items?.length
      ? t.items.reduce((s, it) => s + Number(it.quantity || 0), 0)
      : Number(t.quantity || 0);

    if (dir === 'in') day.stockInQty += qty;
    else day.stockOutQty += qty;

    if (['cash_sale', 'cash_sales', 'credit_sale', 'credit_sales', 'sales_import'].includes(vt)) {
      const ch = classifySaleChannel(t);
      const rev = Number(t.totalRevenue || t.totalAmount || 0);
      if (ch === 'credit_sale') day.creditSalesTotal += rev;
      else day.cashSalesTotal += rev;
      day.vatTotal += Number(t.vatAmount || 0);
    }
  }

  for (const p of purchases) {
    const dk = formatLocalDate(p.purchaseDate, tzOffset);
    const day = ensureDay(dk);
    day.purchasesTotal += Number(p.totalAmount || 0);
  }

  const days = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
  res.setHeader('X-Records-Count', String(days.length));
  res.json({
    success: true,
    period: { from: targetFrom, to: targetTo },
    days,
  });
});

// @desc    Generate OpenAPI 3.0 specification for external ERP developers
// @route   GET /api/external/v1/openapi.json
const getOpenApiSpec = asyncHandler(async (req, res) => {
  const host = req.get('host') || 'localhost:5000';
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const baseUrl = `${proto}://${host}/api/external/v1`;

  res.json({
    openapi: '3.0.3',
    info: {
      title: 'Sharp Plus ERP External Integration API',
      version: '1.0.0',
      description: 'REST API for remote ERP systems to query live stock balances, stock & sales transactions, sales audits, fiscal FS/MRC verification, and stock ledgers.',
    },
    servers: [{ url: baseUrl, description: 'Active Sharp Plus ERP Server' }],
    components: {
      securitySchemes: {
        ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
        BearerAuth: { type: 'http', scheme: 'bearer' },
      },
    },
    security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
    paths: {
      '/ping': { get: { summary: 'Test connectivity and view granted scopes' } },
      '/stock-balance': {
        get: {
          summary: 'Get real-time & historical stock balances (JSON or CSV)',
          parameters: [
            { name: 'store', in: 'query', schema: { type: 'string' } },
            { name: 'code', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['all', 'in_stock', 'low_stock', 'out_of_stock'] } },
            { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'updatedSince', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'csv'] } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 100 } },
          ],
        },
      },
      '/transactions': {
        get: {
          summary: 'List stock and sales voucher transactions with line items',
          parameters: [
            { name: 'voucherType', in: 'query', schema: { type: 'string' } },
            { name: 'voucherNo', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'updatedSince', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'csv'] } },
          ],
        },
      },
      '/sales-audit': {
        get: {
          summary: 'Comprehensive sales audit, cash/credit breakdown, FS/MRC checks, Z-Closings & anomalies',
          parameters: [
            { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'store', in: 'query', schema: { type: 'string' } },
            { name: 'includeZeroed', in: 'query', schema: { type: 'boolean', default: true } },
            { name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'csv'] } },
          ],
        },
      },
      '/reports/stock-ledger': {
        get: {
          summary: 'Running stock bin-card ledger for an item code or ID',
          parameters: [
            { name: 'itemCode', in: 'query', schema: { type: 'string' } },
            { name: 'materialId', in: 'query', schema: { type: 'string' } },
            { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
          ],
        },
      },
      '/reports/daily-summary': {
        get: {
          summary: 'Daily consolidated stock, sales, VAT, and purchases summary',
          parameters: [
            { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
          ],
        },
      },
    },
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. INTERNAL INTEGRATION MANAGEMENT (/api/integrations/*)
// ═════════════════════════════════════════════════════════════════════════════

// @desc    Overview stats for Integrations UI
// @route   GET /api/integrations/overview
const getIntegrationOverview = asyncHandler(async (req, res) => {
  const [activeApiKeys, activeWebhooks, remoteConnections, recentLogsCount, failedLogsCount] = await Promise.all([
    ApiKey.countDocuments({ isActive: true }),
    WebhookEndpoint.countDocuments({ isActive: true }),
    RemoteErpConnection.countDocuments({ isActive: true }),
    IntegrationLog.countDocuments({ createdAt: { $gte: new Date(Date.now() - 86400000) } }),
    IntegrationLog.countDocuments({ success: false, createdAt: { $gte: new Date(Date.now() - 86400000) } }),
  ]);

  res.json({
    activeApiKeys,
    activeWebhooks,
    remoteConnections,
    callsLast24h: recentLogsCount,
    errorsLast24h: failedLogsCount,
  });
});

// ── API Keys CRUD ────────────────────────────────────────────────────────────

const getApiKeys = asyncHandler(async (req, res) => {
  const keys = await ApiKey.find()
    .select('-keyHash')
    .sort({ createdAt: -1 })
    .lean();
  res.json(keys);
});

const createApiKey = asyncHandler(async (req, res) => {
  const { name, scopes, allowedIps, rateLimitPerMinute, expiresAt, notes, tinNumber, companyId, companyName } = req.body;
  if (!name || !String(name).trim()) {
    res.status(400);
    throw new Error('API key name is required.');
  }

  const rawSecret = `sk_erp_${crypto.randomBytes(24).toString('hex')}`;
  const keyPrefix = `${rawSecret.slice(0, 14)}...${rawSecret.slice(-4)}`;
  const keyHash = hashApiKey(rawSecret);

  const validScopes = Array.isArray(scopes) && scopes.length > 0
    ? scopes
    : ['read:stock_balance', 'read:transactions', 'read:sales_audit', 'read:reports'];

  const cleanIps = Array.isArray(allowedIps)
    ? allowedIps.map((s) => String(s).trim()).filter(Boolean)
    : typeof allowedIps === 'string'
      ? allowedIps.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  const created = await ApiKey.create({
    name: String(name).trim(),
    keyPrefix,
    keyHash,
    company: companyId || null,
    companyName: companyName || '',
    tinNumber: tinNumber ? String(tinNumber).trim() : '',
    scopes: validScopes,
    allowedIps: cleanIps,
    rateLimitPerMinute: Number(rateLimitPerMinute) || 120,
    expiresAt: expiresAt ? new Date(expiresAt) : null,
    notes: notes || '',
    createdBy: req.user?._id,
    createdByName: req.user?.name || 'Admin',
  });

  const safeObj = created.toObject();
  delete safeObj.keyHash;

  res.status(201).json({
    apiKey: safeObj,
    plainTextKey: rawSecret,
    message: 'API key generated. Copy this secret now — it cannot be displayed again.',
  });
});

const updateApiKey = asyncHandler(async (req, res) => {
  const doc = await ApiKey.findById(req.params.id);
  if (!doc) {
    res.status(404);
    throw new Error('API key not found.');
  }
  const { name, scopes, allowedIps, rateLimitPerMinute, isActive, notes } = req.body;
  if (name !== undefined) doc.name = String(name).trim();
  if (Array.isArray(scopes)) doc.scopes = scopes;
  if (allowedIps !== undefined) {
    doc.allowedIps = Array.isArray(allowedIps)
      ? allowedIps.map((s) => String(s).trim()).filter(Boolean)
      : String(allowedIps).split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (rateLimitPerMinute !== undefined) doc.rateLimitPerMinute = Number(rateLimitPerMinute) || 120;
  if (typeof isActive === 'boolean') doc.isActive = isActive;
  if (notes !== undefined) doc.notes = notes;
  await doc.save();

  const safeObj = doc.toObject();
  delete safeObj.keyHash;
  res.json(safeObj);
});

const deleteApiKey = asyncHandler(async (req, res) => {
  const doc = await ApiKey.findByIdAndDelete(req.params.id);
  if (!doc) {
    res.status(404);
    throw new Error('API key not found.');
  }
  res.json({ message: 'API key revoked and deleted.' });
});

// ── Webhooks CRUD & Test ─────────────────────────────────────────────────────

const getWebhooks = asyncHandler(async (req, res) => {
  const list = await WebhookEndpoint.find().sort({ createdAt: -1 }).lean();
  res.json(list);
});

const createWebhook = asyncHandler(async (req, res) => {
  const { name, url, events, secret, customHeaders } = req.body;
  if (!name || !url) {
    res.status(400);
    throw new Error('Webhook name and target URL are required.');
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    res.status(400);
    throw new Error('Invalid webhook URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    res.status(400);
    throw new Error('Webhook URL must use http:// or https://');
  }

  const created = await WebhookEndpoint.create({
    name: String(name).trim(),
    url: String(url).trim(),
    secret: secret && String(secret).trim() ? String(secret).trim() : `whsec_${crypto.randomBytes(20).toString('hex')}`,
    events: Array.isArray(events) && events.length > 0 ? events : undefined,
    customHeaders: customHeaders && typeof customHeaders === 'object' ? customHeaders : {},
    createdBy: req.user?._id,
  });

  res.status(201).json(created);
});

const updateWebhook = asyncHandler(async (req, res) => {
  const doc = await WebhookEndpoint.findById(req.params.id);
  if (!doc) {
    res.status(404);
    throw new Error('Webhook endpoint not found.');
  }
  const { name, url, events, isActive, customHeaders } = req.body;
  if (name !== undefined) doc.name = String(name).trim();
  if (url !== undefined) doc.url = String(url).trim();
  if (Array.isArray(events)) doc.events = events;
  if (typeof isActive === 'boolean') doc.isActive = isActive;
  if (customHeaders && typeof customHeaders === 'object') doc.customHeaders = customHeaders;
  await doc.save();
  res.json(doc);
});

const deleteWebhook = asyncHandler(async (req, res) => {
  const doc = await WebhookEndpoint.findByIdAndDelete(req.params.id);
  if (!doc) {
    res.status(404);
    throw new Error('Webhook endpoint not found.');
  }
  res.json({ message: 'Webhook endpoint deleted.' });
});

const testWebhook = asyncHandler(async (req, res) => {
  const doc = await WebhookEndpoint.findById(req.params.id).lean();
  if (!doc) {
    res.status(404);
    throw new Error('Webhook endpoint not found.');
  }

  const result = await deliverToEndpoint(doc, 'integration.test', {
    message: 'Test webhook delivery from Sharp Plus ERP',
    triggeredBy: req.user?.name || 'Admin',
    sampleStockAlert: { itemCode: 'TEST-001', currentStock: 25 },
  });

  res.json(result);
});

// ── Remote ERP Connections, Connectivity Test, Reconciliation & Push ─────────

const getRemoteConnections = asyncHandler(async (req, res) => {
  const list = await RemoteErpConnection.find().sort({ createdAt: -1 }).lean();
  // Mask credentials when returning list
  const masked = list.map((c) => ({
    ...c,
    hasCredentials: Boolean(c.authCredentials),
    authCredentials: c.authCredentials ? '••••••••' : '',
  }));
  res.json(masked);
});

const createRemoteConnection = asyncHandler(async (req, res) => {
  const { name, erpType, baseUrl, authType, authHeaderName, authCredentials, endpoints, notes } = req.body;
  if (!name || !baseUrl) {
    res.status(400);
    throw new Error('Remote ERP name and base URL are required.');
  }
  const normalizedBase = normalizeRemoteBaseUrl(baseUrl);
  if (!normalizedBase) {
    res.status(400);
    throw new Error('Base URL must be a valid host, IP:Port (e.g. 196.191.244.129:7864), or http(s):// URL.');
  }
  const safeHeader = authHeaderName && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(authHeaderName.trim())
    ? authHeaderName.trim()
    : 'X-API-Key';

  let connDoc = await RemoteErpConnection.findOne({ baseUrl: normalizedBase });
  if (!connDoc) {
    connDoc = await RemoteErpConnection.create({
      name: String(name).trim(),
      erpType: erpType || 'generic_rest',
      baseUrl: normalizedBase,
      authType: authType || 'api_key',
      authHeaderName: safeHeader,
      authCredentials: authCredentials || '',
      endpoints: {
        healthPath: endpoints?.healthPath || '/ping',
        stockBalancePath: endpoints?.stockBalancePath || '/stock-balance',
        transactionsPath: endpoints?.transactionsPath || '/transactions',
        salesAuditPath: endpoints?.salesAuditPath || '/sales-audit',
        pushPath: endpoints?.pushPath || '/sync/receive',
      },
      notes: notes || '',
      createdBy: req.user?._id,
    });
  } else {
    connDoc.name = String(name).trim();
    if (erpType) connDoc.erpType = erpType;
    if (authType) connDoc.authType = authType;
    connDoc.authHeaderName = safeHeader;
    if (authCredentials && authCredentials !== '••••••••') connDoc.authCredentials = authCredentials;
    if (endpoints && typeof endpoints === 'object') {
      connDoc.endpoints = { ...(connDoc.endpoints || {}), ...endpoints };
    }
    if (notes !== undefined) connDoc.notes = notes;
    connDoc.isActive = true;
    await connDoc.save();
  }

  // Immediately initiate direct API handshake & initial snapshot push upon integration
  const directCommunication = await performDirectHandshakeAndSync(connDoc, { pushSnapshot: true });

  res.status(201).json({
    ...connDoc.toObject(),
    hasCredentials: Boolean(connDoc.authCredentials),
    authCredentials: connDoc.authCredentials ? '••••••••' : '',
    directCommunication,
  });
});

const updateRemoteConnection = asyncHandler(async (req, res) => {
  const doc = await RemoteErpConnection.findById(req.params.id);
  if (!doc) {
    res.status(404);
    throw new Error('Remote ERP connection not found.');
  }
  const { name, erpType, baseUrl, authType, authHeaderName, authCredentials, endpoints, isActive, notes } = req.body;
  if (name !== undefined) doc.name = String(name).trim();
  if (erpType !== undefined) doc.erpType = erpType;
  if (baseUrl !== undefined) {
    const normalized = normalizeRemoteBaseUrl(baseUrl);
    if (!normalized) {
      res.status(400);
      throw new Error('Invalid Base URL format.');
    }
    doc.baseUrl = normalized;
  }
  if (authType !== undefined) doc.authType = authType;
  if (authHeaderName !== undefined) doc.authHeaderName = authHeaderName;
  if (authCredentials !== undefined && authCredentials !== '••••••••') doc.authCredentials = authCredentials;
  if (endpoints && typeof endpoints === 'object') {
    doc.endpoints = { ...doc.endpoints, ...endpoints };
  }
  if (typeof isActive === 'boolean') doc.isActive = isActive;
  if (notes !== undefined) doc.notes = notes;
  await doc.save();

  res.json({
    ...doc.toObject(),
    hasCredentials: Boolean(doc.authCredentials),
    authCredentials: doc.authCredentials ? '••••••••' : '',
  });
});

const deleteRemoteConnection = asyncHandler(async (req, res) => {
  const doc = await RemoteErpConnection.findByIdAndDelete(req.params.id);
  if (!doc) {
    res.status(404);
    throw new Error('Remote ERP connection not found.');
  }
  res.json({ message: 'Remote ERP connection deleted.' });
});

const fetchRemoteJson = async (url, headers, method = 'GET', body = null) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await resp.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 500) };
    }
    return { ok: resp.ok, status: resp.status, data };
  } finally {
    clearTimeout(timer);
  }
};

// @desc    Test HTTP connectivity to a configured Remote ERP
// @route   POST /api/integrations/remote-erp/:id/test
const testRemoteConnection = asyncHandler(async (req, res) => {
  const conn = await RemoteErpConnection.findById(req.params.id).lean();
  if (!conn) {
    res.status(404);
    throw new Error('Remote ERP connection not found.');
  }

  const dc = await performDirectHandshakeAndSync(conn, { pushSnapshot: false });
  res.json({
    success: dc.connected,
    statusCode: dc.statusCode,
    durationMs: dc.durationMs,
    url: dc.url || joinUrl(conn.baseUrl, conn.endpoints?.healthPath || '/ping'),
    resolvedHealthPath: dc.resolvedHealthPath,
    message: dc.message,
    error: dc.connected ? '' : dc.message,
  });
});

// @desc    Reconcile Local Stock Balance & Sales Audit against Remote ERP (or provided remote payload)
// @route   POST /api/integrations/remote-erp/:id/reconcile
const reconcileRemoteErp = asyncHandler(async (req, res) => {
  const conn = await RemoteErpConnection.findById(req.params.id);
  if (!conn) {
    res.status(404);
    throw new Error('Remote ERP connection not found.');
  }

  const { mode = 'both', from, to } = req.body; // 'stock' | 'sales_audit' | 'both'
  const startedAt = Date.now();
  const headers = buildRemoteHeaders(conn);
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  qs.set('limit', '1000');
  const querySuffix = qs.toString() ? `?${qs.toString()}` : '';

  const report = {
    connectionName: conn.name,
    checkedAt: new Date().toISOString(),
    stockComparison: null,
    salesAuditComparison: null,
    errors: [],
  };

  // 1. Stock Balance Cross-Check
  if (mode === 'stock' || mode === 'both') {
    const stockUrl = joinUrl(conn.baseUrl, conn.endpoints?.stockBalancePath || '/stock-balance') + querySuffix;
    try {
      const remoteRes = await fetchRemoteJson(stockUrl, headers);
      if (!remoteRes.ok) {
        report.errors.push(`Stock endpoint HTTP ${remoteRes.status}`);
      } else {
        const remoteItems = Array.isArray(remoteRes.data)
          ? remoteRes.data
          : (remoteRes.data?.items || remoteRes.data?.data || remoteRes.data?.rows || []);

        const localMaterials = await RawMaterial.find({ deletedAt: null, isActive: true })
          .select('code name unit currentStock unitCost')
          .lean();

        const remoteByCode = new Map();
        const remoteByName = new Map();
        for (const r of remoteItems) {
          const codeKey = String(r.itemCode || r.code || r.sku || '').trim().toLowerCase();
          const nameKey = String(r.itemName || r.name || '').trim().toLowerCase();
          if (codeKey) remoteByCode.set(codeKey, r);
          if (nameKey) remoteByName.set(nameKey, r);
        }

        const variances = [];
        let matchedCount = 0;
        let varianceCount = 0;
        let missingInRemote = 0;

        for (const lm of localMaterials) {
          const codeKey = String(lm.code || '').trim().toLowerCase();
          const nameKey = String(lm.name || '').trim().toLowerCase();
          const rm = (codeKey && remoteByCode.get(codeKey)) || (nameKey && remoteByName.get(nameKey));

          const localQty = Number(lm.currentStock || 0);
          if (!rm) {
            missingInRemote++;
            variances.push({
              itemCode: lm.code || '',
              itemName: lm.name,
              unit: lm.unit,
              localQty,
              remoteQty: null,
              difference: localQty,
              status: 'missing_in_remote',
            });
          } else {
            const remoteQty = Number(rm.closingBalance ?? rm.currentStock ?? rm.qty ?? rm.balance ?? 0);
            const diff = Number((localQty - remoteQty).toFixed(4));
            if (Math.abs(diff) > 0.001) {
              varianceCount++;
              variances.push({
                itemCode: lm.code || '',
                itemName: lm.name,
                unit: lm.unit,
                localQty,
                remoteQty,
                difference: diff,
                status: 'qty_mismatch',
              });
            } else {
              matchedCount++;
            }
          }
        }

        report.stockComparison = {
          localCount: localMaterials.length,
          remoteCount: remoteItems.length,
          matchedCount,
          varianceCount,
          missingInRemote,
          variances: variances.slice(0, 200),
        };
      }
    } catch (err) {
      report.errors.push(`Stock endpoint error: ${err.message}`);
    }
  }

  // 2. Sales Audit Cross-Check
  if (mode === 'sales_audit' || mode === 'both') {
    const auditUrl = joinUrl(conn.baseUrl, conn.endpoints?.salesAuditPath || '/sales-audit') + querySuffix;
    try {
      const remoteRes = await fetchRemoteJson(auditUrl, headers);
      if (!remoteRes.ok) {
        report.errors.push(`Sales Audit endpoint HTTP ${remoteRes.status}`);
      } else {
        const remoteVouchers = Array.isArray(remoteRes.data)
          ? remoteRes.data
          : (remoteRes.data?.vouchers || remoteRes.data?.transactions || remoteRes.data?.data || []);

        const df = buildRangeFilter(from, to, req);
        const localFilter = {
          deletedAt: null,
          status: { $ne: 'voided' },
          voucherType: { $in: ['cash_sale', 'cash_sales', 'credit_sale', 'credit_sales', 'sales_import'] },
        };
        if (df) localFilter.date = df;
        const localVouchers = await StockTransaction.find(localFilter)
          .select('voucherNo voucherType paymentType totalRevenue totalAmount date fsNo')
          .lean();

        const remoteByVno = new Map();
        let remoteTotalAmount = 0;
        for (const rv of remoteVouchers) {
          const vKey = String(rv.voucherNo || rv.invoiceNo || rv.reference || '').trim().toUpperCase();
          const amt = Number(rv.totalRevenue ?? rv.totalAmount ?? rv.amount ?? 0);
          remoteTotalAmount += amt;
          if (vKey) remoteByVno.set(vKey, { ...rv, _amt: amt });
        }

        let localTotalAmount = 0;
        let matchedVouchers = 0;
        const voucherDiscrepancies = [];

        for (const lv of localVouchers) {
          const amt = Number(lv.totalRevenue || lv.totalAmount || 0);
          localTotalAmount += amt;
          const vKey = String(lv.voucherNo || '').trim().toUpperCase();
          const rv = vKey ? remoteByVno.get(vKey) : null;
          if (!rv) {
            voucherDiscrepancies.push({
              voucherNo: lv.voucherNo,
              localAmount: amt,
              remoteAmount: null,
              difference: amt,
              status: 'missing_in_remote',
            });
          } else if (Math.abs(amt - rv._amt) > 0.05) {
            voucherDiscrepancies.push({
              voucherNo: lv.voucherNo,
              localAmount: amt,
              remoteAmount: rv._amt,
              difference: Number((amt - rv._amt).toFixed(2)),
              status: 'amount_mismatch',
            });
          } else {
            matchedVouchers++;
          }
        }

        report.salesAuditComparison = {
          localVouchersCount: localVouchers.length,
          remoteVouchersCount: remoteVouchers.length,
          matchedVouchers,
          discrepanciesCount: voucherDiscrepancies.length,
          localTotalSales: Number(localTotalAmount.toFixed(2)),
          remoteTotalSales: Number(remoteTotalAmount.toFixed(2)),
          totalSalesVariance: Number((localTotalAmount - remoteTotalAmount).toFixed(2)),
          discrepancies: voucherDiscrepancies.slice(0, 200),
        };
      }
    } catch (err) {
      report.errors.push(`Sales Audit endpoint error: ${err.message}`);
    }
  }

  const statusVal = report.errors.length === 0
    ? 'success'
    : (report.stockComparison || report.salesAuditComparison ? 'partial' : 'failed');

  conn.lastSyncAt = new Date();
  conn.lastSyncStatus = statusVal;
  conn.lastSyncMessage = report.errors.length ? report.errors.join(' | ') : 'Reconciliation completed cleanly';
  conn.lastSyncSummary = {
    stockMatched: report.stockComparison?.matchedCount ?? null,
    stockVariances: report.stockComparison?.varianceCount ?? null,
    salesMatched: report.salesAuditComparison?.matchedVouchers ?? null,
    salesVariance: report.salesAuditComparison?.totalSalesVariance ?? null,
  };
  await conn.save();

  await IntegrationLog.create({
    direction: 'remote_sync',
    eventOrEndpoint: `RECONCILE (${mode}) -> ${conn.baseUrl}`,
    method: 'POST',
    statusCode: statusVal === 'failed' ? 502 : 200,
    success: statusVal !== 'failed',
    connectionName: conn.name,
    durationMs: Date.now() - startedAt,
    recordsCount: (report.stockComparison?.localCount || 0) + (report.salesAuditComparison?.localVouchersCount || 0),
    message: conn.lastSyncMessage,
  });

  res.json({ success: statusVal !== 'failed', status: statusVal, ...report });
});

// @desc    Push local stock balance & sales audit snapshot to a Remote ERP endpoint
// @route   POST /api/integrations/remote-erp/:id/push
const pushSnapshotToRemoteErp = asyncHandler(async (req, res) => {
  const conn = await RemoteErpConnection.findById(req.params.id);
  if (!conn) {
    res.status(404);
    throw new Error('Remote ERP connection not found.');
  }

  const { from, to, includeStock = true, includeTransactions = true } = req.body;
  const startedAt = Date.now();
  const pushUrl = joinUrl(conn.baseUrl, conn.endpoints?.pushPath || '/sync/receive');
  const headers = buildRemoteHeaders(conn);

  const df = buildRangeFilter(from, to, req);
  const [materials, transactions] = await Promise.all([
    includeStock
      ? RawMaterial.find({ deletedAt: null, isActive: true })
          .select('code name category unit currentStock reorderLevel unitCost storeLocation updatedAt')
          .lean()
      : Promise.resolve([]),
    includeTransactions
      ? StockTransaction.find(df ? { deletedAt: null, date: df } : { deletedAt: null })
          .sort({ date: -1 })
          .limit(500)
          .lean()
      : Promise.resolve([]),
  ]);

  const payload = {
    source: 'Sharp Plus Trading & Inventory ERP',
    exportedAt: new Date().toISOString(),
    period: { from: from || null, to: to || null },
    stockBalances: materials,
    transactions,
  };

  try {
    const result = await fetchRemoteJson(pushUrl, headers, 'POST', payload);
    const durationMs = Date.now() - startedAt;

    conn.lastSyncAt = new Date();
    conn.lastSyncStatus = result.ok ? 'success' : 'failed';
    conn.lastSyncMessage = result.ok
      ? `Pushed ${materials.length} items & ${transactions.length} transactions`
      : `Push failed (HTTP ${result.status})`;
    await conn.save();

    await IntegrationLog.create({
      direction: 'remote_sync',
      eventOrEndpoint: `PUSH -> ${pushUrl}`,
      method: 'POST',
      statusCode: result.status,
      success: result.ok,
      connectionName: conn.name,
      durationMs,
      recordsCount: materials.length + transactions.length,
      message: conn.lastSyncMessage,
    });

    res.json({
      success: result.ok,
      statusCode: result.status,
      durationMs,
      pushedItems: materials.length,
      pushedTransactions: transactions.length,
      remoteResponse: result.data,
    });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    await IntegrationLog.create({
      direction: 'remote_sync',
      eventOrEndpoint: `PUSH -> ${pushUrl}`,
      method: 'POST',
      statusCode: 0,
      success: false,
      connectionName: conn.name,
      durationMs,
      message: err.message,
    });
    res.status(502).json({
      success: false,
      message: `Failed to push to remote ERP: ${err.message}`,
    });
  }
});

// @desc    Fetch remote transactions & stock balances by item code and sync Whole Stock Value
// @route   POST /api/integrations/remote-erp/:id/fetch
const fetchRemoteErpData = asyncHandler(async (req, res) => {
  const conn = await RemoteErpConnection.findById(req.params.id);
  if (!conn) {
    res.status(404);
    throw new Error('Remote ERP connection not found.');
  }

  const {
    from,
    to,
    applyTransactions = true,
    syncStockBalances = true,
    createMissingItems = true,
  } = req.body || {};

  const result = await pullAndSyncFromRemoteErp(conn, {
    from,
    to,
    applyTransactions: Boolean(applyTransactions),
    syncStockBalances: Boolean(syncStockBalances),
    createMissingItems: Boolean(createMissingItems),
    actor: req.user,
  });

  if (!result.connected) {
    return res.status(502).json(result);
  }
  return res.json(result);
});

// @desc    Fetch remote transactions & whole stock value directly from Settings Third-Party config (supports IP:Port)
// @route   POST /api/integrations/remote-erp/fetch-from-settings
const fetchFromSettingsConfig = asyncHandler(async (req, res) => {
  const bodyCfg = req.body || {};
  const companyId = bodyCfg.companyId || req.user?.company || null;
  let setting = companyId ? await Setting.findOne({ company: companyId }).lean() : null;
  if (!setting) setting = await Setting.findOne().lean();

  const savedCfg = setting?.externalApiConfig || {};
  const mergedCfg = {
    ...savedCfg,
    ...(bodyCfg.thirdPartyName !== undefined ? { thirdPartyName: bodyCfg.thirdPartyName } : {}),
    ...(bodyCfg.thirdPartyPlatform !== undefined ? { thirdPartyPlatform: bodyCfg.thirdPartyPlatform } : {}),
    ...(bodyCfg.thirdPartyBaseUrl !== undefined ? { thirdPartyBaseUrl: bodyCfg.thirdPartyBaseUrl } : {}),
    ...(bodyCfg.thirdPartyAuthType !== undefined ? { thirdPartyAuthType: bodyCfg.thirdPartyAuthType } : {}),
    ...(bodyCfg.thirdPartyAuthHeader !== undefined ? { thirdPartyAuthHeader: bodyCfg.thirdPartyAuthHeader } : {}),
    ...(bodyCfg.thirdPartyApiKey !== undefined ? { thirdPartyApiKey: bodyCfg.thirdPartyApiKey } : {}),
    ...(bodyCfg.thirdPartySecretKey !== undefined ? { thirdPartySecretKey: bodyCfg.thirdPartySecretKey } : {}),
    ...(bodyCfg.thirdPartyHealthPath !== undefined ? { thirdPartyHealthPath: bodyCfg.thirdPartyHealthPath } : {}),
    ...(bodyCfg.thirdPartyStockPath !== undefined ? { thirdPartyStockPath: bodyCfg.thirdPartyStockPath } : {}),
    ...(bodyCfg.thirdPartyTransactionsPath !== undefined ? { thirdPartyTransactionsPath: bodyCfg.thirdPartyTransactionsPath } : {}),
    ...(bodyCfg.thirdPartyPushPath !== undefined ? { thirdPartyPushPath: bodyCfg.thirdPartyPushPath } : {}),
  };

  const normalizedBase = normalizeRemoteBaseUrl(mergedCfg.thirdPartyBaseUrl);
  if (!normalizedBase) {
    res.status(400);
    throw new Error('Enter a valid Third-Party API address (e.g. 196.191.244.129:7864 or https://...).');
  }

  let conn = await RemoteErpConnection.findOne({ baseUrl: normalizedBase });
  const credentials = mergedCfg.thirdPartyApiKey || mergedCfg.thirdPartySecretKey || conn?.authCredentials || '';
  const safeAuthHeader =
    mergedCfg.thirdPartyAuthHeader && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(String(mergedCfg.thirdPartyAuthHeader).trim())
      ? String(mergedCfg.thirdPartyAuthHeader).trim()
      : 'X-API-Key';

  if (!conn) {
    conn = await RemoteErpConnection.create({
      name: String(mergedCfg.thirdPartyName || '').trim() || `Third-Party API (${normalizedBase})`,
      erpType: mergedCfg.thirdPartyPlatform || 'generic_rest',
      baseUrl: normalizedBase,
      authType: mergedCfg.thirdPartyAuthType || 'api_key',
      authHeaderName: safeAuthHeader,
      authCredentials: credentials,
      endpoints: {
        healthPath: mergedCfg.thirdPartyHealthPath || '/ping',
        stockBalancePath: mergedCfg.thirdPartyStockPath || '/stock-balance',
        transactionsPath: mergedCfg.thirdPartyTransactionsPath || '/transactions',
        salesAuditPath: '/sales-audit',
        pushPath: mergedCfg.thirdPartyPushPath || '/sync/receive',
      },
      isActive: true,
      createdBy: req.user?._id || null,
    });
  } else {
    if (mergedCfg.thirdPartyName) conn.name = String(mergedCfg.thirdPartyName).trim();
    if (mergedCfg.thirdPartyPlatform) conn.erpType = mergedCfg.thirdPartyPlatform;
    if (mergedCfg.thirdPartyAuthType) conn.authType = mergedCfg.thirdPartyAuthType;
    conn.authHeaderName = safeAuthHeader;
    if (credentials) conn.authCredentials = credentials;
    conn.endpoints = {
      ...(conn.endpoints || {}),
      ...(mergedCfg.thirdPartyHealthPath ? { healthPath: mergedCfg.thirdPartyHealthPath } : {}),
      ...(mergedCfg.thirdPartyStockPath ? { stockBalancePath: mergedCfg.thirdPartyStockPath } : {}),
      ...(mergedCfg.thirdPartyTransactionsPath ? { transactionsPath: mergedCfg.thirdPartyTransactionsPath } : {}),
      ...(mergedCfg.thirdPartyPushPath ? { pushPath: mergedCfg.thirdPartyPushPath } : {}),
    };
    conn.isActive = true;
    await conn.save();
  }

  const result = await pullAndSyncFromRemoteErp(conn, {
    from: bodyCfg.from,
    to: bodyCfg.to,
    applyTransactions: bodyCfg.applyTransactions !== false,
    syncStockBalances: bodyCfg.syncStockBalances !== false,
    createMissingItems: bodyCfg.createMissingItems !== false,
    actor: req.user,
  });

  if (!result.connected) {
    return res.status(502).json(result);
  }
  return res.json(result);
});

// @desc    Receive direct push events / sync payloads from an integrated remote ERP
// @route   POST /api/external/v1/sync/receive
const receiveExternalSync = asyncHandler(async (req, res) => {
  const payload = req.body || {};
  const eventName = req.headers['x-sharpplus-event'] || payload.event || 'remote.sync';
  const itemsCount = Array.isArray(payload.stockBalances)
    ? payload.stockBalances.length
    : (Array.isArray(payload.items) ? payload.items.length : 0);
  const txnsCount = Array.isArray(payload.transactions) ? payload.transactions.length : 0;

  res.setHeader('X-Records-Count', String(itemsCount + txnsCount || 1));

  res.status(200).json({
    success: true,
    received: true,
    event: eventName,
    receivedAt: new Date().toISOString(),
    customerIdentity: {
      tinNumber: req.externalTinNumber || '',
      companyId: req.externalCompany?._id || req.externalApiKey?.company || null,
      companyName: req.externalCompany?.name || req.externalApiKey?.companyName || '',
      apiKeyPrefix: req.externalApiKey?.keyPrefix || '',
    },
    processed: {
      stockBalancesReceived: itemsCount,
      transactionsReceived: txnsCount,
    },
  });
});

// ── Integration Audit Logs ───────────────────────────────────────────────────

const getIntegrationLogs = asyncHandler(async (req, res) => {
  const { direction, success } = req.query;
  const filter = {};
  if (direction && direction !== 'all') filter.direction = direction;
  if (success === 'true') filter.success = true;
  if (success === 'false') filter.success = false;

  const logs = await IntegrationLog.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  res.json(logs);
});

const clearIntegrationLogs = asyncHandler(async (req, res) => {
  await IntegrationLog.deleteMany({});
  res.json({ message: 'Integration logs cleared.' });
});

module.exports = {
  // External API v1
  pingExternalApi,
  getExternalStockBalance,
  getExternalTransactions,
  getExternalSalesAudit,
  getExternalStockLedger,
  getExternalDailySummary,
  getOpenApiSpec,
  receiveExternalSync,
  // Internal Management
  getIntegrationOverview,
  getApiKeys,
  createApiKey,
  updateApiKey,
  deleteApiKey,
  getWebhooks,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  testWebhook,
  getRemoteConnections,
  createRemoteConnection,
  updateRemoteConnection,
  deleteRemoteConnection,
  testRemoteConnection,
  reconcileRemoteErp,
  pushSnapshotToRemoteErp,
  fetchRemoteErpData,
  fetchFromSettingsConfig,
  getIntegrationLogs,
  clearIntegrationLogs,
};
