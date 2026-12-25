const mongoose = require('mongoose');
const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const StockTransaction = require('../models/StockTransaction');
const { VOUCHER_DIRECTION } = require('../models/StockTransaction');
const RawMaterial = require('../models/RawMaterial');
const User = require('../models/User');
const { invalidateDashboardCache } = require('./dashboardController');
const { hasPermission } = require('../middleware/authMiddleware');
const tg = require('../utils/telegramNotifier');
const notify = require('../utils/notificationHelper');
const { dispatchWebhookEvent } = require('../utils/webhookDispatcher');
const {
  normalizeStore,
  getStoreStock,
  validateStockForReduction,
  applyStockMovement,
  reverseStockMovement,
} = require('../utils/stockBalanceHelper');
const {
  buildRangeFilter,
  resolveTransactionDate,
  getClientTimezoneOffset,
  formatLocalDate,
} = require('../utils/dateRangeHelper');

// ── helpers ───────────────────────────────────────────────────────────
const verifyUserPassword = async (userId, password) => {
  const user = await User.findById(userId).select('+password');
  if (!user || !password) return null;
  let ok = await bcrypt.compare(password, user.password);
  if (!ok && typeof password === 'string' && password.trim() !== password) {
    ok = await bcrypt.compare(password.trim(), user.password);
  }
  return ok ? user : null;
};

// ── Auto voucher number ───────────────────────────────────────────────
const getNextVoucherSeq = async (voucherType) => {
  const prefixes = {
    cash_grv: 'CGRV',
    credit_grv: 'CRGRV',
    disposal: 'DISP',
    neg_adjustment: 'NSAV',
    pos_adjustment: 'PSAV',
    psav: 'PSAV',
    nsav: 'NSAV',
    fresh_bazaar: 'FBR',
    sales_import: 'CSV',
    cash_sale: 'CSV',
    credit_sale: 'CrSV',
    cash_sales: 'CSV',
    credit_sales: 'CrSV',
  };
  const effectiveType = (voucherType === 'psav') ? 'pos_adjustment'
    : ((voucherType === 'nsav') ? 'neg_adjustment'
      : ((voucherType === 'cash_sales') ? 'cash_sale'
        : ((voucherType === 'credit_sales') ? 'credit_sale' : voucherType)));
  const prefix = prefixes[voucherType] ?? prefixes[effectiveType] ?? 'TXN';

  const prefixRegex = prefix === 'CSV'
    ? /^(CSV|CSALE)-(\d+)/i
    : (prefix === 'CrSV'
      ? /^(CrSV|CRSV|CRSALE)-(\d+)/i
      : new RegExp(`^${prefix}-(\\d+)`, 'i'));

  const existing = await StockTransaction.find({
    deletedAt: null,
    status: { $ne: 'voided' },
    isVoided: { $ne: true },
    $or: [
      { voucherType: { $in: [voucherType, effectiveType] } },
      { voucherNo: prefixRegex },
    ],
  })
    .select('voucherNo')
    .lean();

  let maxNum = 0;
  for (const doc of existing) {
    if (doc.voucherNo) {
      const match = String(doc.voucherNo).match(/(\d+)/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > maxNum) maxNum = val;
      }
    }
  }

  return { prefix, nextSeq: maxNum + 1 };
};

const generateVoucherNo = async (voucherType) => {
  const { prefix, nextSeq } = await getNextVoucherSeq(voucherType);
  return `${prefix}-${String(nextSeq).padStart(5, '0')}`;
};

const getNextVoucherNo = asyncHandler(async (req, res) => {
  const { voucherType = 'cash_grv' } = req.query;
  const vNo = await generateVoucherNo(voucherType);
  res.json({ voucherNo: vNo });
});

// ── Auto Fiscal Serial (FS) Number for Sales ──────────────────────────────
const getNextFsSeq = async () => {
  const activeFilter = { deletedAt: null, status: { $ne: 'voided' }, isVoided: { $ne: true } };
  const highest = await StockTransaction.findOne({ ...activeFilter, fsNumber: { $gt: 0 } })
    .sort({ fsNumber: -1 })
    .select('fsNumber')
    .lean();

  let nextFs = 1;
  if (highest && highest.fsNumber) {
    nextFs = highest.fsNumber + 1;
  } else {
    const existing = await StockTransaction.find({
      ...activeFilter,
      fsNo: { $exists: true, $ne: '' },
    })
      .select('fsNo')
      .lean();

    let maxNum = 0;
    for (const doc of existing) {
      const match = String(doc.fsNo).match(/(\d+)/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > maxNum) maxNum = val;
      }
    }
    if (maxNum > 0) {
      nextFs = maxNum + 1;
    } else {
      const count = await StockTransaction.countDocuments({
        ...activeFilter,
        voucherType: { $in: ['cash_sale', 'credit_sale', 'sales_import'] },
      });
      nextFs = count + 1;
    }
  }

  return nextFs;
};

const generateFsNo = async () => {
  const nextFs = await getNextFsSeq();
  return {
    fsNo: `FS No.${String(nextFs).padStart(8, '0')}`,
    fsNumber: nextFs,
  };
};

// ── GET /api/transactions ─────────────────────────────────────────────
const getTransactions = asyncHandler(async (req, res) => {
  const {
    voucherType, material, from, to, fromTime, toTime, paymentStatus, paymentType, search,
    status, objectState, consigneeUnit, storeLocation, device, deviceName,
    user: filterUser, code, voucherCode,
  } = req.query;

  const filter = { deletedAt: null };
  const isSalesQuery = voucherType === 'sales' || ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales', 'sales_import'].includes(voucherType);
  if (req.user?.role !== 'developer') {
    const { getCachedModules } = require('../middleware/moduleGateMiddleware');
    const modules = await getCachedModules(req.user?.company || null);
    if (modules && modules.salesMarketing === false) {
      if (isSalesQuery) {
        res.status(403);
        throw new Error('Access Denied: Sales and Marketing MS is currently deactivated by the System Owner & Developer.');
      }
      // If general transaction query, exclude sales vouchers from results
      filter.voucherType = { $nin: ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales', 'sales_import'] };
    }
    if (modules && modules.cashSales === false && ['cash_sale', 'cash_sales'].includes(voucherType)) {
      res.status(403);
      throw new Error('Access Denied: Cash Sales is currently deactivated by the System Owner & Developer.');
    }
    if (modules && modules.creditSales === false && ['credit_sale', 'credit_sales'].includes(voucherType)) {
      res.status(403);
      throw new Error('Access Denied: Credit Sales is currently deactivated by the System Owner & Developer.');
    }
  }

  if (voucherType === 'sales') {
    filter.voucherType = { $in: ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales', 'zeroing', 'sales_import'] };
  } else if (voucherType === 'stock') {
    filter.voucherType = {
      $in: [
        'cash_grv',
        'credit_grv',
        'pos_adjustment',
        'neg_adjustment',
        'psav',
        'nsav',
        'disposal',
        'fresh_bazaar',
        'inventory_count',
        'inventory_closing',
      ],
    };
  } else if (voucherType) {
    filter.voucherType = voucherType;
  }

  // Status / ObjectState filtering (support 'prepared' -> 'pending')
  const requestedStatus = (status || objectState || '').toLowerCase();
  if (requestedStatus && requestedStatus !== 'all' && requestedStatus !== 'all states') {
    if (requestedStatus === 'prepared') {
      filter.status = 'pending';
    } else if (requestedStatus === 'voided') {
      filter.status = 'voided';
    } else {
      filter.status = requestedStatus;
    }
  } else {
    filter.status = { $ne: 'deleted' };
  }

  // ConsigneeUnit / Store Location
  const andConditions = [];
  const reqStore = consigneeUnit || storeLocation;
  if (reqStore && reqStore !== 'all' && reqStore !== 'all units') {
    andConditions.push({
      $or: [
        { consigneeUnit: reqStore },
        { storeLocation: reqStore },
        { 'items.storeLocation': reqStore },
      ],
    });
  }

  // Device filtering
  const reqDevice = device || deviceName;
  if (reqDevice && reqDevice !== 'all' && reqDevice !== 'all devices') {
    filter.deviceName = { $regex: reqDevice, $options: 'i' };
  }

  // User filtering
  if (filterUser && filterUser !== 'all' && filterUser !== 'all users') {
    filter.performedBy = filterUser;
  }

  // Voucher Code direct filter
  const targetCode = code || voucherCode;
  if (targetCode) {
    filter.voucherNo = { $regex: targetCode, $options: 'i' };
  }

  if (paymentStatus && paymentStatus !== 'all') filter.paymentStatus = paymentStatus;
  if (paymentType && paymentType !== 'all') filter.paymentType = paymentType;
  if (material) {
    andConditions.push({
      $or: [{ material }, { 'items.material': material }],
    });
  }

  if (search) {
    const sRegex = { $regex: search, $options: 'i' };
    andConditions.push({
      $or: [
        { voucherNo: sRegex },
        { customerName: sRegex },
        { customerPhone: sRegex },
        { reference: sRegex },
        { tin: sRegex },
        { storeLocation: sRegex },
        { consigneeUnit: sRegex },
      ],
    });
  }

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  if (from || to || fromTime || toTime) {
    const dateRangeFilter = buildRangeFilter(from, to, req, fromTime, toTime);
    if (dateRangeFilter) {
      filter.date = dateRangeFilter;
    }
  }

  const transactions = await StockTransaction.find(filter)
    .populate('material', 'name code unit unitCost category currentStock storeLocation')
    .populate('items.material', 'name code unit unitCost category currentStock storeLocation')
    .populate('supplier', 'name tin contactPerson phone address')
    .populate('employee', 'firstName lastName employeeId phone department')
    .populate('performedBy', 'name role email')
    .populate('checkedBy', 'name role')
    .populate('approvedBy', 'name role')
    .populate('postedBy', 'name role')
    .sort({ date: -1, createdAt: -1 })
    .limit(500)
    .lean();

  let inventoryCountTxns = [];
  if (voucherType === 'stock' || voucherType === 'inventory_count' || voucherType === 'inventory_closing') {
    try {
      const InventoryCount = require('../models/InventoryCount');
      const countFilter = { deletedAt: null };
      if (requestedStatus && requestedStatus !== 'all' && requestedStatus !== 'all states') {
        countFilter.status = requestedStatus === 'pending' ? { $in: ['draft', 'submitted'] } : requestedStatus;
      }
      if (reqStore && reqStore !== 'all') {
        countFilter.storeLocation = reqStore;
      }
      const counts = await InventoryCount.find(countFilter)
        .populate('createdBy', 'name role email')
        .populate('approvedBy', 'name role')
        .populate('lines.material', 'name code unit unitCost category currentStock storeLocation')
        .lean();

      inventoryCountTxns = counts.map((c) => {
        const isClosing = c.status === 'closed' || Boolean(c.closingDate);
        const vType = isClosing ? 'inventory_closing' : 'inventory_count';
        const vNo = c.title || (isClosing ? `ICL-${c.periodYear}-${String(c.periodMonth).padStart(2, '0')}` : `IC-${c.periodYear}-${String(c.periodMonth).padStart(2, '0')}`);
        const items = (c.lines || []).map((l) => ({
          material: l.material || { _id: l.material, name: l.materialName, unit: l.unit },
          quantity: Math.abs(l.variance || 0) || Number(l.physicalCount || l.systemBalance || 0),
          uom: l.unit || l.material?.unit || 'Pcs',
          unitCost: l.wac || l.material?.unitCost || 0,
          storeLocation: c.storeLocation,
          systemBalance: l.systemBalance,
          physicalCount: l.physicalCount,
          variance: l.variance,
        }));
        return {
          _id: c._id,
          voucherNo: vNo,
          voucherType: vType,
          type: (c.netVarianceValue >= 0) ? 'in' : 'out',
          status: c.status === 'draft' || c.status === 'submitted' ? 'pending' : c.status,
          date: c.closingDate || c.approvedAt || c.submittedAt || c.createdAt,
          storeLocation: c.storeLocation,
          consigneeUnit: c.storeLocation,
          items,
          quantity: c.totalItems || items.length,
          totalAmount: Math.abs(c.netVarianceValue || 0),
          performedBy: c.createdBy,
          approvedBy: c.approvedBy,
          notes: c.notes || `Inventory count session for ${c.storeLocation}`,
          createdAt: c.createdAt,
        };
      });
    } catch (err) {
      console.warn('Failed to fetch InventoryCount auxiliary records:', err.message);
    }
  }

  const combined = [...transactions, ...inventoryCountTxns];
  combined.sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));

  res.json(combined);
});


// ── POST /api/transactions ────────────────────────────────────────────
const createTransaction = asyncHandler(async (req, res) => {
  const {
    voucherType, voucherNo, supplier,
    items = [],
    reason, reference, notes, date,
    attachments = [],
    attachment = '',
    customerName,
    customerPhone,
    customerAddress,
    paymentType,
    paymentStatus,
    amountPaid,
    dueDate,
  } = req.body;

  if (!VOUCHER_DIRECTION[voucherType]) {
    res.status(400);
    throw new Error(`Unknown voucher type: ${voucherType}`);
  }

  const isSalesVoucher = ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales', 'sales_import'].includes(voucherType);
  if (isSalesVoucher && req.user?.role !== 'developer') {
    const { getCachedModules } = require('../middleware/moduleGateMiddleware');
    const modules = await getCachedModules(req.user?.company || null);
    if (modules && modules.salesMarketing === false) {
      res.status(403);
      throw new Error('Access Denied: Sales and Marketing MS is currently deactivated by the System Owner & Developer.');
    }
    if (modules && modules.cashSales === false && ['cash_sale', 'cash_sales'].includes(voucherType)) {
      res.status(403);
      throw new Error('Access Denied: Cash Sales is currently deactivated by the System Owner & Developer.');
    }
    if (modules && modules.creditSales === false && ['credit_sale', 'credit_sales'].includes(voucherType)) {
      res.status(403);
      throw new Error('Access Denied: Credit Sales is currently deactivated by the System Owner & Developer.');
    }
  }

  const direction = VOUCHER_DIRECTION[voucherType];

  if (!items.length) {
    res.status(400);
    throw new Error('At least one item is required.');
  }

  if ((voucherType === 'cash_grv' || voucherType === 'credit_grv') && !supplier) {
    res.status(400);
    throw new Error('Supplier is required for Goods Receiving Vouchers.');
  }

  const isGRV = (voucherType === 'cash_grv' || voucherType === 'credit_grv');
  let assignedTin = (req.body.tin || '').trim();
  if (!assignedTin && supplier) {
    try {
      const Supplier = require('../models/Supplier');
      const supDoc = await Supplier.findById(supplier).select('tin');
      if (supDoc?.tin) assignedTin = supDoc.tin;
    } catch { /* ignore */ }
  }

  let assignedEmployee = req.body.employee || undefined;
  let assignedEmployeeName = (req.body.employeeName || '').trim();
  let assignedEmployeeCode = (req.body.employeeCode || '').trim();
  let assignedEmployeePhone = (req.body.employeePhone || '').trim();

  if (assignedEmployee) {
    try {
      const Employee = require('../models/Employee');
      const empDoc = await Employee.findById(assignedEmployee);
      if (empDoc) {
        if (!assignedEmployeeName) assignedEmployeeName = `${empDoc.firstName} ${empDoc.lastName}`.trim();
        if (!assignedEmployeeCode) assignedEmployeeCode = empDoc.employeeId || `Emp-${empDoc._id.toString().slice(-5)}-`;
        if (!assignedEmployeePhone) assignedEmployeePhone = empDoc.phone || '';
      }
    } catch { /* ignore */ }
  }

  const assignedConsigneeUnit = (req.body.consigneeUnit || req.body.storeLocation || 'Main Store').trim();
  const assignedStoreLocation = (req.body.storeLocation || req.body.consigneeUnit || 'Main Store').trim();
  const assignedDeviceName = (req.body.deviceName || req.body.device || 'Web Client').trim();

  const assignedTaxRate = typeof req.body.taxRate === 'number' ? Number(req.body.taxRate) : 15;
  const isTaxInclusive = req.body.isVatInclusive !== false;

  const productPriceByCode = new Map();
  const productPriceByName = new Map();
  if (isSalesVoucher) {
    try {
      const Product = require('../models/Product');
      const prods = await Product.find({ deletedAt: null, sellingPrice: { $gt: 0 } })
        .select('code name sellingPrice')
        .lean();
      for (const p of prods) {
        const sp = Number(p.sellingPrice) || 0;
        if (sp <= 0) continue;
        if (p.code) productPriceByCode.set(String(p.code).trim().toLowerCase(), sp);
        if (p.name) productPriceByName.set(String(p.name).trim().toLowerCase(), sp);
      }
    } catch { /* ignore */ }
  }

  const resolvedItems = [];
  for (const item of items) {
    const mat = await RawMaterial.findById(item.material);
    if (!mat) {
      res.status(404);
      throw new Error(`Material not found: ${item.material}`);
    }
    const unitCost = isSalesVoucher
      ? (Number(mat.unitCost) > 0 ? Number(mat.unitCost) : (Number(item.unitCost) || 0))
      : (Number(item.unitCost) || mat.unitCost || 0);
    const discount = Number(item.discount) || 0;
    const additionalCharge = Number(item.additionalCharge) || 0;
    const serialNumber = (item.serialNumber || '').trim();
    const category = (item.category || mat.category || '').trim();
    const itemLocation = (item.storeLocation || mat.storeLocation || assignedStoreLocation || '').trim();
    const matCodeKey = String(mat.code || '').trim().toLowerCase();
    const matNameKey = String(mat.name || '').trim().toLowerCase();
    const linkedProductPrice = productPriceByCode.get(matCodeKey) || productPriceByName.get(matNameKey) || 0;
    const catalogSellingPrice = Number(mat.sellingPrice) > 0 ? Number(mat.sellingPrice) : linkedProductPrice;
    const sellingPrice = Number(item.sellingPrice) > 0
      ? Number(item.sellingPrice)
      : (catalogSellingPrice > 0 ? catalogSellingPrice : unitCost);
    const rawCost = unitCost * Number(item.quantity);
    const lineTotal = Math.max(0, rawCost - discount + additionalCharge);
    const totalCost = lineTotal;
    const rawLineSalesGross = Math.max(0, sellingPrice * Number(item.quantity) - discount);
    const totalRevenue = item.totalRevenue !== undefined && item.totalRevenue !== null && !Number.isNaN(Number(item.totalRevenue))
      ? Number(item.totalRevenue)
      : (!isTaxInclusive && assignedTaxRate > 0
          ? Number((rawLineSalesGross * (1 + assignedTaxRate / 100)).toFixed(2))
          : Number(rawLineSalesGross.toFixed(2)));

    const itemTaxRate = item.taxRate !== undefined ? Number(item.taxRate) : assignedTaxRate;
    let itemSubTotal = item.subTotal !== undefined ? Number(item.subTotal) : lineTotal;
    let itemTaxAmount = item.taxAmount !== undefined ? Number(item.taxAmount) : 0;
    if (itemTaxRate > 0 && !itemTaxAmount) {
      const basis = isSalesVoucher ? totalRevenue : lineTotal;
      if (isTaxInclusive) {
        itemSubTotal = Number((basis / (1 + itemTaxRate / 100)).toFixed(2));
        itemTaxAmount = Number((basis - itemSubTotal).toFixed(2));
      } else {
        itemSubTotal = isSalesVoucher ? rawLineSalesGross : lineTotal;
        itemTaxAmount = Number((itemSubTotal * (itemTaxRate / 100)).toFixed(2));
      }
    }

    const { getStoreStock } = require('../utils/stockBalanceHelper');
    const detectedAvailable = getStoreStock(mat, itemLocation || assignedStoreLocation || 'Main Store');
    const openingBal = item.openingBalance !== undefined ? Number(item.openingBalance) : (item.systemStock !== undefined ? Number(item.systemStock) : detectedAvailable);
    const finalBal = direction === 'in'
      ? Math.round((openingBal + Number(item.quantity)) * 10000) / 10000
      : Math.round((openingBal - Number(item.quantity)) * 10000) / 10000;

    const systemStock = openingBal;
    const physicalCount = (item.physicalCount !== null && item.physicalCount !== undefined && item.physicalCount !== '') ? Number(item.physicalCount) : null;
    const projectedBalance = item.projectedBalance !== undefined ? Number(item.projectedBalance) : finalBal;
    const reconciliationNote = (item.reconciliationNote || '').trim();

    resolvedItems.push({
      material: mat._id,
      articleCode: mat.code || item.articleCode || '',
      articleName: mat.name || item.articleName || '',
      materialCode: mat.code || '',
      materialName: mat.name || '',
      quantity: Number(item.quantity),
      uom: item.uom || mat.unit || '',
      unitCost,
      discount,
      additionalCharge,
      serialNumber,
      category,
      storeLocation: itemLocation,
      openingBalance: openingBal,
      initialStock: openingBal,
      availableStock: openingBal,
      stockBalance: finalBal,
      remainingStock: finalBal,
      finalStock: finalBal,
      itemsSoldOut: direction === 'out' ? Number(item.quantity) : 0,
      deductQuantity: direction === 'out' ? Number(item.quantity) : 0,
      systemStock,
      physicalCount,
      projectedBalance,
      reconciliationNote,
      hasNote: Boolean(item.hasNote && (item.lineNote || '').trim()),
      lineNote: (item.lineNote || '').trim(),
      taxRate: itemTaxRate,
      taxAmount: itemTaxAmount,
      subTotal: itemSubTotal,
      sellingPrice,
      totalCost,
      totalRevenue,
      _doc: mat
    });
  }

  const isSale = (voucherType === 'cash_sale' || voucherType === 'credit_sale' || voucherType === 'cash_sales' || voucherType === 'credit_sales');
  const isCredit = (voucherType === 'credit_sale' || voucherType === 'credit_sales');
  const canonicalVoucherType = isSale ? (isCredit ? 'credit_sale' : 'cash_sale') : voucherType;

  // Enforce negative stock validation for outward vouchers unless negative adjustment or approved
  const isAdjustmentOrApprovedOut = canonicalVoucherType === 'neg_adjustment' || canonicalVoucherType === 'nsav' || req.body.allowNegativeStock === true;
  if (direction === 'out' && !isAdjustmentOrApprovedOut) {
    const val = await validateStockForReduction(resolvedItems, assignedStoreLocation);
    if (!val.valid) {
      res.status(400);
      throw new Error(val.error);
    }
  }

  const rawTotalAmount = resolvedItems.reduce((s, i) => s + i.totalCost, 0);
  const grossSalesTotal = resolvedItems.reduce((s, i) => s + (i.totalRevenue || 0), 0);
  const withholdingEnabled = Boolean(req.body.withholdingEnabled);
  const withholdingRate = withholdingEnabled ? Math.max(0, Number(req.body.withholdingRate) || 0) : 0;

  // VAT & Fiscal Tax Calculation
  let computedSubTotal = req.body.subTotal !== undefined ? Number(req.body.subTotal) : 0;
  let computedVat = req.body.vatAmount !== undefined ? Number(req.body.vatAmount) : (req.body.taxAmount !== undefined ? Number(req.body.taxAmount) : 0);
  let computedGrandTotal = rawTotalAmount;

  if (isSale) {
    if (!computedSubTotal || (assignedTaxRate > 0 && !computedVat)) {
      if (isTaxInclusive) {
        computedSubTotal = assignedTaxRate > 0 ? Number((grossSalesTotal / (1 + assignedTaxRate / 100)).toFixed(2)) : grossSalesTotal;
        computedVat = Number((grossSalesTotal - computedSubTotal).toFixed(2));
      } else {
        computedSubTotal = grossSalesTotal;
        computedVat = assignedTaxRate > 0 ? Number((computedSubTotal * (assignedTaxRate / 100)).toFixed(2)) : 0;
      }
    }
    const whAmt = withholdingEnabled
      ? (req.body.withholdingAmount !== undefined ? Number(req.body.withholdingAmount) : Number(((computedSubTotal * withholdingRate) / 100).toFixed(2)))
      : 0;
    computedGrandTotal = req.body.grandTotal !== undefined
      ? Number(req.body.grandTotal)
      : Number(Math.max(0, grossSalesTotal - whAmt).toFixed(2));
  }

  const totalRevenue = isSale ? computedGrandTotal : grossSalesTotal;
  const computedWithholdingAmount = isSale && withholdingEnabled
    ? (req.body.withholdingAmount !== undefined ? Number(req.body.withholdingAmount) : Number(((computedSubTotal * withholdingRate) / 100).toFixed(2)))
    : 0;
  const grossProfit = totalRevenue - rawTotalAmount;
  const assignedPaymentType = paymentType || (isCredit ? 'credit' : 'cash');
  const initialAmountPaid = isSale ? (isCredit ? Number(amountPaid) || 0 : totalRevenue) : 0;
  const assignedPaymentStatus = paymentStatus || (isCredit
    ? (initialAmountPaid >= totalRevenue && totalRevenue > 0 ? 'paid' : (initialAmountPaid > 0 ? 'partial' : 'unpaid'))
    : 'paid');

  if (isGRV) {
    if (req.body.subTotal !== undefined && req.body.vatAmount !== undefined) {
      computedSubTotal = Number(req.body.subTotal);
      computedVat = Number(req.body.vatAmount);
      computedGrandTotal = Number(req.body.totalAmount || (computedSubTotal + computedVat));
    } else if (isTaxInclusive) {
      computedSubTotal = assignedTaxRate > 0 ? Number((rawTotalAmount / (1 + assignedTaxRate / 100)).toFixed(2)) : rawTotalAmount;
      computedVat = Number((rawTotalAmount - computedSubTotal).toFixed(2));
      computedGrandTotal = rawTotalAmount;
    } else {
      computedSubTotal = rawTotalAmount;
      computedVat = assignedTaxRate > 0 ? Number((computedSubTotal * (assignedTaxRate / 100)).toFixed(2)) : 0;
      computedGrandTotal = Number((computedSubTotal + computedVat).toFixed(2));
    }
  } else if (!isSale) {
    computedSubTotal = rawTotalAmount;
  }

  const formattedAttachments = Array.isArray(attachments) && attachments.length > 0
    ? attachments.map(a => ({
      url: a.url || a,
      name: a.name || 'Receipt',
      mimeType: a.mimeType || 'image/jpeg',
      size: a.size || 0,
      uploadedAt: a.uploadedAt || new Date(),
    }))
    : (attachment ? [{ url: attachment, name: 'Receipt', mimeType: 'image/jpeg', size: 0, uploadedAt: new Date() }] : []);

  let assignedFsNo = req.body.fsNo || '';
  let assignedFsNumber = req.body.fsNumber || 0;
  if (isSale && !assignedFsNo) {
    const fsData = await generateFsNo();
    assignedFsNo = fsData.fsNo;
    assignedFsNumber = fsData.fsNumber;
  }

  let assignedVoucherNo = (voucherNo || '').trim();
  if (isSale) {
    // Preserve valid system sales voucher numbers (CSV-00001 / CrSV-00001 / CSALE-00001 / CRSALE-00001)
    const isValidSalesFormat = /^(CSV|CrSV|CRSV|CSALE|CRSALE)-\d{4,}$/i.test(assignedVoucherNo);
    if (!isValidSalesFormat) {
      assignedVoucherNo = await generateVoucherNo(canonicalVoucherType);
    }
  } else if (!assignedVoucherNo) {
    assignedVoucherNo = await generateVoucherNo(canonicalVoucherType);
  }

  const firstItem = resolvedItems[0];
  const txnData = {
    voucherType: canonicalVoucherType,
    voucherNo: assignedVoucherNo,
    fsNo: assignedFsNo,
    fsNumber: assignedFsNumber,
    mrc: req.body.mrc || 'SPM00000189',
    supplier: supplier || undefined,
    employee: assignedEmployee || undefined,
    employeeName: assignedEmployeeName,
    employeeCode: assignedEmployeeCode,
    employeePhone: assignedEmployeePhone,
    tin: assignedTin,
    storeLocation: assignedStoreLocation,
    consigneeUnit: assignedConsigneeUnit,
    deviceName: assignedDeviceName,
    type: direction,
    material: firstItem.material,
    quantity: firstItem.quantity,
    unitCost: firstItem.unitCost,
    items: resolvedItems.map(it => ({
      material: it.material,
      articleCode: it.articleCode || '',
      articleName: it.articleName || '',
      materialCode: it.materialCode || '',
      materialName: it.materialName || '',
      quantity: it.quantity,
      uom: it.uom,
      unitCost: it.unitCost,
      discount: it.discount,
      additionalCharge: it.additionalCharge,
      serialNumber: it.serialNumber,
      category: it.category,
      storeLocation: it.storeLocation,
      openingBalance: it.openingBalance,
      initialStock: it.initialStock,
      availableStock: it.availableStock,
      stockBalance: it.stockBalance,
      remainingStock: it.remainingStock,
      finalStock: it.finalStock,
      itemsSoldOut: it.itemsSoldOut,
      deductQuantity: it.deductQuantity,
      systemStock: it.systemStock,
      physicalCount: it.physicalCount,
      projectedBalance: it.projectedBalance,
      reconciliationNote: it.reconciliationNote,
      hasNote: Boolean(it.hasNote),
      lineNote: it.lineNote || '',
      taxRate: it.taxRate,
      taxAmount: it.taxAmount,
      subTotal: it.subTotal,
      sellingPrice: it.sellingPrice,
      totalCost: it.totalCost,
      totalRevenue: it.totalRevenue,
    })),
    reason: reason || (isSale ? `${voucherType === 'cash_sale' ? 'Cash Sale' : 'Credit Sale'}` : ''),
    reference: reference || '',
    notes: notes || '',
    remark: req.body.remark || '',
    purpose: req.body.purpose || 'Standard Sale',
    activity: req.body.activity || '',
    creditTerms: req.body.creditTerms || '',
    withholdingEnabled,
    withholdingRate,
    withholdingAmount: computedWithholdingAmount,
    grandTotal: computedGrandTotal,
    discount: req.body.discount !== undefined ? Number(req.body.discount) : resolvedItems.reduce((s, i) => s + (i.discount || 0), 0),
    additionalCharge: req.body.additionalCharge !== undefined ? Number(req.body.additionalCharge) : resolvedItems.reduce((s, i) => s + (i.additionalCharge || 0), 0),
    date: resolveTransactionDate(date, req),
    attachment: attachment || (formattedAttachments[0]?.url || ''),
    attachments: formattedAttachments,
    performedBy: req.user._id,
    subTotal: computedSubTotal,
    totalAmount: isSale ? rawTotalAmount : computedGrandTotal,
    totalRevenue: isSale ? totalRevenue : 0,
    grossProfit: isSale ? grossProfit : 0,
    taxRate: assignedTaxRate,
    taxableAmount: computedSubTotal,
    vatAmount: computedVat,
    taxAmount: computedVat,
    isVatInclusive: isTaxInclusive,
    customerName: customerName || (voucherType === 'cash_sale' ? 'Walk-in Customer' : ''),
    customerPhone: customerPhone || '',
    customerAddress: customerAddress || '',
    paymentType: assignedPaymentType,
    paymentStatus: assignedPaymentStatus,
    amountPaid: initialAmountPaid,
    dueDate: dueDate ? new Date(dueDate) : null,
    stockApplied: ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'neg_adjustment', 'psav', 'nsav'].includes(canonicalVoucherType),
    status: 'pending',
    postedBy: undefined,
    postedAt: undefined,
    trail: [{
      action: 'pending',
      by: req.user._id,
      byName: req.user.name,
      byRole: req.user.role,
      note: isSale
        ? `${voucherType === 'credit_sale' ? 'Credit' : 'Cash'} sale recorded (awaiting review & approval before posting)`
        : ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'neg_adjustment', 'psav', 'nsav'].includes(canonicalVoucherType)
          ? `Voucher prepared and stock effect performed immediately in real balance for ${resolvedItems.length} individual item(s).`
          : 'Voucher prepared (awaiting approval before stock balance update)',
    }],
  };

  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
  } catch {
    session = null;
  }

  let transaction;
  try {
    const shouldApplyStockOnPrepare = ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'neg_adjustment', 'psav', 'nsav'].includes(canonicalVoucherType);
    if (shouldApplyStockOnPrepare) {
      if (direction === 'out' && !isAdjustmentOrApprovedOut) {
        const val = await validateStockForReduction(resolvedItems, assignedStoreLocation, session);
        if (!val.valid) {
          throw new Error(val.error);
        }
      }
      await applyStockMovement(resolvedItems, direction, session, {
        defaultStore: assignedStoreLocation,
        updateWac: ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'psav'].includes(canonicalVoucherType),
      });
    }

    const [createdTxn] = await StockTransaction.create([txnData], session ? { session } : {});
    transaction = createdTxn;

    // If this is a direct sale, also create companion SalesRecord
    if (isSale) {
      try {
        const SalesRecord = require('../models/SalesRecord');
        await SalesRecord.create([{
          saleDate: txnData.date,
          reference: txnData.voucherNo,
          notes: `${voucherType === 'cash_sale' ? 'Cash Sale' : 'Credit Sale'}${customerName ? ' — ' + customerName : ''}`,
          source: voucherType,
          lines: resolvedItems.map(i => ({
            productName: i._doc.name,
            productCode: i._doc.code || '',
            quantitySold: i.quantity,
            sellingPrice: i.sellingPrice,
            revenue: i.totalRevenue,
            cogs: i.totalCost,
            grossProfit: i.totalRevenue - i.totalCost,
            matchStatus: 'direct_material',
            ingredientsUsed: [{
              materialId: i.material,
              materialName: i._doc.name,
              unit: i._doc.unit,
              quantityUsed: i.quantity,
              unitCost: i.unitCost,
              totalCost: i.totalCost,
            }],
          })),
          totalRevenue: txnData.totalRevenue,
          totalCOGS: txnData.totalAmount,
          grossProfit: txnData.grossProfit,
          profitMargin: txnData.totalRevenue > 0 ? (txnData.grossProfit / txnData.totalRevenue) * 100 : 0,
          stockTransaction: transaction._id,
          importedBy: req.user._id,
        }], session ? { session } : {});
      } catch (sErr) {
        console.warn('[Sale] Could not create companion SalesRecord:', sErr.message);
      }
    }

    if (session) {
      await session.commitTransaction();
      session.endSession();
    }
  } catch (err) {
    if (session) {
      await session.abortTransaction();
      session.endSession();
    }
    res.status(400);
    throw err;
  }

  const populated = await StockTransaction.findById(transaction._id)
    .populate('material', 'name unit unitCost category currentStock')
    .populate('items.material', 'name unit unitCost category currentStock')
    .populate('supplier', 'name')
    .populate('performedBy checkedBy approvedBy postedBy', 'name role email');

  invalidateDashboardCache();
  tg.notifyTransaction(populated, req.user);

  const resolveVoucherNotificationLink = (doc, action = 'create') => {
    const vt = String(doc?.voucherType || '').toLowerCase();
    let base = '/transactions';
    if (vt === 'cash_grv') base = '/transactions/cash-grv';
    else if (vt === 'credit_grv') base = '/transactions/credit-grv';
    else if (vt === 'pos_adjustment' || vt === 'psav') base = '/transactions/pos-adjustment';
    else if (vt === 'neg_adjustment' || vt === 'nsav') base = '/transactions/neg-adjustment';
    else if (vt === 'disposal') base = '/transactions/disposal';
    else if (vt === 'credit_sale' || vt === 'credit_sales') {
      base = ['approve', 'post', 'void'].includes(action) ? '/sub-system/sales-marketing/credit-sales' : '/sales/credit';
    } else if (vt === 'cash_sale' || vt === 'cash_sales') {
      base = ['approve', 'post', 'void'].includes(action) ? '/sub-system/sales-marketing/cash-sales' : '/sales/cash';
    }
    const vNo = doc?.voucherNo ? `?voucher=${encodeURIComponent(doc.voucherNo)}` : '';
    return `${base}${vNo}`;
  };

  const targetLink = resolveVoucherNotificationLink(populated, 'create');

  // Notify privileged users who have approval/review rights
  try {
    const approverFilter = {
      role: { $in: ['developer', 'admin', 'manager'] },
      isActive: true,
    };
    if (populated.company) {
      approverFilter.$or = [{ company: populated.company }, { role: 'developer' }];
    }
    const approvers = await User.find(approverFilter).select('_id name role');

    for (const approver of approvers) {
      if (approver._id.toString() !== req.user._id.toString()) {
        notify.push({
          type: 'transaction',
          title: isSale
            ? `${voucherType === 'credit_sale' ? 'Credit' : 'Cash'} Sale Awaiting Approval`
            : 'Voucher Awaiting Approval',
          message: `${req.user.name} recorded ${populated.voucherNo} (${isSale ? (voucherType === 'credit_sale' ? 'Credit Sale' : 'Cash Sale') : 'Voucher'}) — ETB ${(populated.totalRevenue || populated.totalAmount).toLocaleString()} requiring review & approval.`,
          icon: '⏳',
          link: targetLink,
          severity: 'warning',
          userId: approver._id,
        });
      }
    }
  } catch (nErr) {
    console.warn('[Sale Notify] Failed to notify approvers:', nErr.message);
  }

  // Notify the submitting user
  notify.push({
    type: 'transaction',
    title: isSale ? 'Sale Submitted for Approval' : 'New Stock Transaction',
    message: `${populated.voucherNo} recorded and sent for review & approval before inventory deduction.`,
    icon: isSale ? '📝' : (populated.type === 'in' ? '📥' : '📤'),
    link: targetLink,
    severity: 'info',
    userId: req.user._id
  });
  dispatchWebhookEvent('transaction.created', {
    id: populated._id,
    voucherNo: populated.voucherNo,
    voucherType: populated.voucherType,
    status: populated.status,
    storeLocation: populated.storeLocation,
    totalAmount: populated.totalAmount,
    totalRevenue: populated.totalRevenue,
    itemsCount: populated.items?.length || 0,
  });
  if (populated.stockApplied) {
    dispatchWebhookEvent('stock.updated', {
      voucherNo: populated.voucherNo,
      voucherType: populated.voucherType,
      storeLocation: populated.storeLocation,
      items: (populated.items || []).map((i) => ({
        articleCode: i.articleCode || i.materialCode || i.material?.code || '',
        quantity: i.quantity,
        stockBalance: i.stockBalance ?? i.remainingStock ?? null,
      })),
    });
  }
  if (isSale) {
    dispatchWebhookEvent('sales.recorded', {
      voucherNo: populated.voucherNo,
      voucherType: populated.voucherType,
      paymentType: populated.paymentType,
      totalRevenue: populated.totalRevenue || populated.totalAmount,
      customerName: populated.customerName,
      fsNo: populated.fsNo,
    });
  }
  res.status(201).json(populated);
});
// ── PUT /api/transactions/:id ─────────────────────────────────────────
const updateTransaction = asyncHandler(async (req, res) => {
  const transaction = await StockTransaction.findById(req.params.id);
  if (!transaction) {
    res.status(404);
    throw new Error('Transaction not found');
  }

  // Once performed and posted (or voided), a transaction is permanently locked and cannot be edited by anyone
  if (transaction.status === 'posted' || transaction.status === 'voided') {
    res.status(400);
    throw new Error(`Cannot edit transaction in "${transaction.status}" status. Once performed and posted, it is not editable again.`);
  }
  // Pending rule for non-developer accounts
  if (transaction.status !== 'pending' && req.user?.role !== 'developer') {
    res.status(400);
    throw new Error(`Cannot edit transaction in "${transaction.status}" status. Only pending transactions can be edited.`);
  }
  const {
    voucherType = transaction.voucherType,
    voucherNo,
    supplier,
    items = [],
    reason,
    reference,
    notes,
    date,
    attachments = [],
    attachment = '',
  } = req.body;

  if (!VOUCHER_DIRECTION[voucherType]) {
    res.status(400);
    throw new Error(`Unknown voucher type: ${voucherType}`);
  }

  const newDirection = VOUCHER_DIRECTION[voucherType];
  const oldDirection = transaction.type || VOUCHER_DIRECTION[transaction.voucherType];

  if (!items.length) {
    res.status(400);
    throw new Error('At least one item is required.');
  }

  if ((voucherType === 'cash_grv' || voucherType === 'credit_grv') && !supplier) {
    res.status(400);
    throw new Error('Supplier is required for Goods Receiving Vouchers.');
  }

  const assignedStoreLocation = (req.body.storeLocation || req.body.consigneeUnit || transaction.storeLocation || 'Main Store').trim();
  const assignedTaxRate = typeof req.body.taxRate === 'number' ? Number(req.body.taxRate) : (transaction.taxRate || 15);
  const isTaxInclusive = req.body.isVatInclusive !== false;

  const resolvedItems = [];
  for (const item of items) {
    const mat = await RawMaterial.findById(item.material);
    if (!mat) {
      res.status(404);
      throw new Error(`Material not found: ${item.material}`);
    }
    const unitCost = Number(item.unitCost) || mat.unitCost || 0;
    const discount = Number(item.discount) || 0;
    const additionalCharge = Number(item.additionalCharge) || 0;
    const serialNumber = (item.serialNumber || '').trim();
    const category = (item.category || mat.category || '').trim();
    const itemLocation = (item.storeLocation || mat.storeLocation || assignedStoreLocation || '').trim();
    const sellingPrice = Number(item.sellingPrice) || unitCost;
    const rawCost = unitCost * Number(item.quantity);
    const lineTotal = Math.max(0, rawCost - discount + additionalCharge);
    const totalCost = lineTotal;
    const rawLineSalesGross = Math.max(0, sellingPrice * Number(item.quantity) - discount);
    const totalRevenue = item.totalRevenue !== undefined && item.totalRevenue !== null && !Number.isNaN(Number(item.totalRevenue))
      ? Number(item.totalRevenue)
      : (!isTaxInclusive && assignedTaxRate > 0
          ? Number((rawLineSalesGross * (1 + assignedTaxRate / 100)).toFixed(2))
          : Number(rawLineSalesGross.toFixed(2)));

    const itemTaxRate = item.taxRate !== undefined ? Number(item.taxRate) : assignedTaxRate;
    let itemSubTotal = item.subTotal !== undefined ? Number(item.subTotal) : lineTotal;
    let itemTaxAmount = item.taxAmount !== undefined ? Number(item.taxAmount) : 0;
    if (itemTaxRate > 0 && !itemTaxAmount) {
      const basis = isSalesVoucher ? totalRevenue : lineTotal;
      if (isTaxInclusive) {
        itemSubTotal = Number((basis / (1 + itemTaxRate / 100)).toFixed(2));
        itemTaxAmount = Number((basis - itemSubTotal).toFixed(2));
      } else {
        itemSubTotal = isSalesVoucher ? rawLineSalesGross : lineTotal;
        itemTaxAmount = Number((itemSubTotal * (itemTaxRate / 100)).toFixed(2));
      }
    }

    const { getStoreStock } = require('../utils/stockBalanceHelper');
    const detectedAvailable = getStoreStock(mat, itemLocation || transaction.storeLocation || 'Main Store');
    const openingBal = item.openingBalance !== undefined ? Number(item.openingBalance) : (item.systemStock !== undefined ? Number(item.systemStock) : detectedAvailable);
    const finalBal = newDirection === 'in'
      ? Math.round((openingBal + Number(item.quantity)) * 10000) / 10000
      : Math.round((openingBal - Number(item.quantity)) * 10000) / 10000;

    const systemStock = openingBal;
    const physicalCount = (item.physicalCount !== null && item.physicalCount !== undefined && item.physicalCount !== '') ? Number(item.physicalCount) : null;
    const projectedBalance = item.projectedBalance !== undefined ? Number(item.projectedBalance) : finalBal;
    const reconciliationNote = (item.reconciliationNote || '').trim();

    resolvedItems.push({
      material: mat._id,
      articleCode: mat.code || item.articleCode || '',
      articleName: mat.name || item.articleName || '',
      materialCode: mat.code || '',
      materialName: mat.name || '',
      quantity: Number(item.quantity),
      uom: item.uom || mat.unit || '',
      unitCost,
      discount,
      additionalCharge,
      serialNumber,
      category,
      storeLocation: itemLocation,
      openingBalance: openingBal,
      initialStock: openingBal,
      availableStock: openingBal,
      stockBalance: finalBal,
      remainingStock: finalBal,
      finalStock: finalBal,
      itemsSoldOut: newDirection === 'out' ? Number(item.quantity) : 0,
      deductQuantity: newDirection === 'out' ? Number(item.quantity) : 0,
      systemStock,
      physicalCount,
      projectedBalance,
      reconciliationNote,
      hasNote: Boolean(item.hasNote && (item.lineNote || '').trim()),
      lineNote: (item.lineNote || '').trim(),
      taxRate: itemTaxRate,
      taxAmount: itemTaxAmount,
      subTotal: itemSubTotal,
      sellingPrice,
      totalCost,
      totalRevenue,
    });
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
  } catch {
    session = null;
  }

  try {
    // 1. If stock was previously applied, reverse the old stock movement first
    if (transaction.stockApplied) {
      const oldItems = transaction.items?.length
        ? transaction.items
        : [{ material: transaction.material, quantity: transaction.quantity, storeLocation: transaction.storeLocation }];
      await reverseStockMovement(oldItems, oldDirection, session, {
        defaultStore: transaction.storeLocation,
      });
      transaction.stockApplied = false;
    }

    const isApprovedOrPosted = ['approved', 'posted'].includes(transaction.status);
    const shouldApplyStockOnPrepare = ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'neg_adjustment', 'psav', 'nsav'].includes(voucherType);
    const mustApplyStock = shouldApplyStockOnPrepare || isApprovedOrPosted;

    // 2. Validate negative stock reduction for new items if stock is to be applied
    const assignedStore = req.body.storeLocation || req.body.consigneeUnit || transaction.storeLocation || 'Main Store';
    const isAdjustmentOrApprovedOut = voucherType === 'neg_adjustment' || voucherType === 'nsav' || req.body.allowNegativeStock === true;
    if (mustApplyStock && newDirection === 'out' && !isAdjustmentOrApprovedOut) {
      const val = await validateStockForReduction(resolvedItems, assignedStore, session);
      if (!val.valid) {
        throw new Error(val.error);
      }
    }

    // 3. Apply stock movement for GRVs & Adjustments immediately at preparation time, or upon approval/posting
    if (mustApplyStock) {
      await applyStockMovement(resolvedItems, newDirection, session, {
        defaultStore: assignedStore,
        updateWac: ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'psav'].includes(voucherType),
      });
      transaction.stockApplied = true;
    } else {
      transaction.stockApplied = false;
    }

    // 4. Update transaction document
    const rawTotalAmount = resolvedItems.reduce((s, i) => s + i.totalCost, 0);
    const formattedAttachments = Array.isArray(attachments) && attachments.length > 0
      ? attachments.map(a => ({
        url: a.url || a,
        name: a.name || 'Receipt',
        mimeType: a.mimeType || 'image/jpeg',
        size: a.size || 0,
        uploadedAt: a.uploadedAt || new Date(),
      }))
      : (attachment ? [{ url: attachment, name: 'Receipt', mimeType: 'image/jpeg', size: 0, uploadedAt: new Date() }] : []);

    const firstItem = resolvedItems[0];

    transaction.voucherType = voucherType;
    if (voucherNo) transaction.voucherNo = voucherNo;
    transaction.supplier = supplier || undefined;
    if (req.body.customer !== undefined) transaction.customer = req.body.customer || undefined;
    if (req.body.customerName !== undefined) transaction.customerName = req.body.customerName;
    if (req.body.paymentStatus !== undefined) transaction.paymentStatus = req.body.paymentStatus;
    if (req.body.dueDate !== undefined) transaction.dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
    if (req.body.amountPaid !== undefined) transaction.amountPaid = Number(req.body.amountPaid);
    if (req.body.employee !== undefined) transaction.employee = req.body.employee || undefined;
    if (req.body.employeeName !== undefined) transaction.employeeName = req.body.employeeName;
    if (req.body.employeeCode !== undefined) transaction.employeeCode = req.body.employeeCode;
    if (req.body.employeePhone !== undefined) transaction.employeePhone = req.body.employeePhone;
    if (req.body.tin !== undefined) transaction.tin = req.body.tin;
    if (req.body.consigneeUnit) transaction.consigneeUnit = req.body.consigneeUnit;
    if (req.body.storeLocation) transaction.storeLocation = req.body.storeLocation;
    if (req.body.deviceName) transaction.deviceName = req.body.deviceName;
    if (req.body.remark !== undefined) transaction.remark = req.body.remark;
    if (req.body.purpose !== undefined) transaction.purpose = req.body.purpose;
    if (req.body.activity !== undefined) transaction.activity = req.body.activity;
    if (req.body.creditTerms !== undefined) transaction.creditTerms = req.body.creditTerms;
    if (req.body.withholdingEnabled !== undefined) transaction.withholdingEnabled = Boolean(req.body.withholdingEnabled);
    if (req.body.withholdingRate !== undefined) transaction.withholdingRate = Number(req.body.withholdingRate) || 0;
    if (req.body.withholdingAmount !== undefined) transaction.withholdingAmount = Number(req.body.withholdingAmount) || 0;
    if (req.body.grandTotal !== undefined) transaction.grandTotal = Number(req.body.grandTotal) || 0;
    if (req.body.totalRevenue !== undefined) transaction.totalRevenue = Number(req.body.totalRevenue) || 0;
    if (req.body.paymentType !== undefined) transaction.paymentType = req.body.paymentType;
    if (req.body.isVatInclusive !== undefined) transaction.isVatInclusive = Boolean(req.body.isVatInclusive);
    if (req.body.discount !== undefined) transaction.discount = Number(req.body.discount);
    if (req.body.additionalCharge !== undefined) transaction.additionalCharge = Number(req.body.additionalCharge);
    if (req.body.subTotal !== undefined) transaction.subTotal = Number(req.body.subTotal);
    if (req.body.vatAmount !== undefined) transaction.vatAmount = Number(req.body.vatAmount);
    if (req.body.taxRate !== undefined) transaction.taxRate = Number(req.body.taxRate);
    transaction.type = newDirection;
    transaction.material = firstItem.material;
    transaction.quantity = firstItem.quantity;
    transaction.unitCost = firstItem.unitCost;
    transaction.items = resolvedItems.map(it => ({
      material: it.material,
      articleCode: it.articleCode || '',
      articleName: it.articleName || '',
      materialCode: it.materialCode || '',
      materialName: it.materialName || '',
      quantity: it.quantity,
      uom: it.uom || '',
      unitCost: it.unitCost,
      discount: it.discount || 0,
      additionalCharge: it.additionalCharge || 0,
      serialNumber: it.serialNumber || '',
      category: it.category || '',
      storeLocation: it.storeLocation || '',
      openingBalance: it.openingBalance,
      initialStock: it.initialStock,
      availableStock: it.availableStock,
      stockBalance: it.stockBalance,
      remainingStock: it.remainingStock,
      finalStock: it.finalStock,
      itemsSoldOut: it.itemsSoldOut,
      deductQuantity: it.deductQuantity,
      systemStock: it.systemStock || 0,
      physicalCount: it.physicalCount,
      projectedBalance: it.projectedBalance || 0,
      reconciliationNote: it.reconciliationNote || '',
      hasNote: Boolean(it.hasNote),
      lineNote: it.lineNote || '',
      taxRate: it.taxRate || 15,
      taxAmount: it.taxAmount || 0,
      subTotal: it.subTotal || it.totalCost,
      sellingPrice: it.sellingPrice || 0,
      totalCost: it.totalCost,
      totalRevenue: it.totalRevenue || 0,
    }));
    transaction.reason = reason || '';
    transaction.reference = reference || '';
    transaction.notes = notes || '';
    if (date !== undefined) transaction.date = resolveTransactionDate(date, req);
    transaction.attachments = formattedAttachments;
    transaction.attachment = formattedAttachments.length > 0 ? formattedAttachments[0].url : '';
    transaction.totalAmount = req.body.totalAmount !== undefined ? Number(req.body.totalAmount) : rawTotalAmount;

    if (!transaction.trail) transaction.trail = [];
    transaction.trail.push({
      action: req.user?.role === 'developer' && transaction.status !== 'pending' ? 'updated' : 'pending',
      by: req.user._id,
      byName: req.user.name,
      byRole: req.user.role,
      note: 'Voucher details updated and stock movement re-applied',
      at: new Date(),
    });

    // Synchronize companion SalesRecord if this is a sales voucher
    if (['cash_sale', 'credit_sale'].includes(transaction.voucherType)) {
      try {
        const SalesRecord = require('../models/SalesRecord');
        const salesDoc = await SalesRecord.findOne({ voucherNo: transaction.voucherNo });
        if (salesDoc) {
          salesDoc.customerName = transaction.customerName;
          salesDoc.totalRevenue = transaction.totalAmount;
          salesDoc.totalAmount = transaction.totalAmount;
          salesDoc.paymentStatus = transaction.paymentStatus || salesDoc.paymentStatus;
          salesDoc.items = resolvedItems.map(i => ({
            material: i.material,
            quantity: i.quantity,
            unitPrice: i.sellingPrice || i.unitCost,
            totalPrice: (i.sellingPrice || i.unitCost) * i.quantity,
          }));
          await salesDoc.save({ session: session || undefined });
        }
      } catch (err) {
        console.warn('Could not update companion sales record:', err.message);
      }
    }

    await transaction.save({ session: session || undefined });

    if (session) {
      await session.commitTransaction();
      session.endSession();
    }
  } catch (err) {
    if (session) {
      await session.abortTransaction();
      session.endSession();
    }
    res.status(400);
    throw err;
  }

  const populated = await StockTransaction.findById(transaction._id)
    .populate('material', 'name code unit unitCost category currentStock storeLocation')
    .populate('items.material', 'name code unit unitCost category currentStock storeLocation')
    .populate('supplier', 'name tin contactPerson phone address')
    .populate('employee', 'firstName lastName employeeId phone department')
    .populate('performedBy checkedBy approvedBy postedBy', 'name role email');

  invalidateDashboardCache();
  tg.notifyTransactionUpdated(populated, req.user);
  res.json(populated);
});

// ── DELETE /api/transactions/:id ──────────────────────────────────────
const deleteTransaction = asyncHandler(async (req, res) => {
  const transaction = await StockTransaction.findById(req.params.id);
  if (!transaction) { res.status(404); throw new Error('Transaction not found'); }

  // STRICT SECURITY: Only Developer and Admin (with explicit voidTransactions privilege) can delete/void transactions.
  if (req.user?.role === 'developer') {
    // Unrestricted developer access
  } else if (req.user?.role === 'admin') {
    const Setting = require('../models/Setting');
    const companyScope = transaction.company || req.user.company;
    const settings = (companyScope ? await Setting.findOne({ company: companyScope }) : null) || (await Setting.findOne());
    const adminAllowed = Boolean(settings?.allowAdminVoidDelete || settings?.rolePermissions?.voidTransactions?.admin);
    if (!adminAllowed) {
      res.status(403);
      throw new Error('Access denied — No privilege: System Developer/Owner has not granted Admin permission to void or delete transactions (voidTransactions).');
    }
  } else {
    res.status(403);
    throw new Error(`Access denied — No privilege: Your role (${req.user?.role || 'user'}) does not have permission to void or delete transactions.`);
  }

  const { reason, password } = req.body || {};
  if (!password) {
    res.status(400);
    throw new Error('Passkey (password) is required to void or delete this voucher.');
  }
  const verifiedActor = await verifyUserPassword(req.user._id, password);
  if (!verifiedActor) {
    res.status(403);
    throw new Error('Incorrect passkey / password. Please re-enter your password to authorize voiding.');
  }

  const voidReason = String(reason || req.query?.reason || '').trim();
  if (!voidReason) {
    res.status(400);
    throw new Error('Please provide a reason for voiding this voucher.');
  }

  const direction = transaction.type || VOUCHER_DIRECTION[transaction.voucherType];

  // Only reverse stock if it was actually applied to inventory
  if (transaction.stockApplied) {
    const itemsToReverse = transaction.items?.length
      ? transaction.items
      : [{ material: transaction.material, quantity: transaction.quantity, storeLocation: transaction.storeLocation }];

    try {
      await reverseStockMovement(itemsToReverse, direction, null, {
        defaultStore: transaction.storeLocation,
        ignoreMissing: true,
      });
    } catch (err) {
      console.warn(`[deleteTransaction] Stock reversal warning for voucher ${transaction.voucherNo}:`, err.message);
    }
    transaction.stockApplied = false;
  }

  // If already voided, soft-delete to Recycle Bin; otherwise mark voided (Canceled) and keep visible in origin list
  const now = new Date();
  const alreadyVoided = transaction.status === 'voided';
  transaction.status = 'voided';
  transaction.voidReason = voidReason;
  if (!transaction.reason) transaction.reason = voidReason;
  transaction.voidedBy = req.user?._id;
  transaction.voidedAt = now;
  if (alreadyVoided) {
    transaction.deletedAt = now;
    transaction.deletedBy = req.user?.name || 'System';
    transaction.deletedFrom = 'transactions';
  }
  transaction.trail = transaction.trail || [];
  transaction.trail.push({
    action: 'voided',
    by: req.user?._id,
    byName: req.user?.name || 'System',
    byRole: req.user?.role || '',
    note: voidReason,
  });
  await transaction.save();

  // Also soft-delete any companion SalesRecord so Dashboard never counts voided sales
  try {
    const SalesRecord = require('../models/SalesRecord');
    await SalesRecord.updateMany(
      { stockTransaction: transaction._id },
      { $set: { deletedAt: now, deletedBy: req.user?.name || 'System', deletedFrom: 'transactions' } }
    );
  } catch { }

  tg.notifyTransactionDeleted(transaction, req.user);
  const voidedVt = String(transaction.voucherType || '').toLowerCase();
  const voidedBase =
    voidedVt === 'cash_grv' ? '/transactions/cash-grv'
    : voidedVt === 'credit_grv' ? '/transactions/credit-grv'
    : (voidedVt === 'pos_adjustment' || voidedVt === 'psav') ? '/transactions/pos-adjustment'
    : (voidedVt === 'neg_adjustment' || voidedVt === 'nsav') ? '/transactions/neg-adjustment'
    : voidedVt === 'disposal' ? '/transactions/disposal'
    : (voidedVt === 'credit_sale' || voidedVt === 'credit_sales') ? '/sub-system/sales-marketing/credit-sales'
    : (voidedVt === 'cash_sale' || voidedVt === 'cash_sales') ? '/sub-system/sales-marketing/cash-sales'
    : '/transactions';
  const voidedLink = `${voidedBase}${transaction.voucherNo ? `?voucher=${encodeURIComponent(transaction.voucherNo)}` : ''}`;
  notify.push({
    type: 'transaction',
    title: `Voucher VOIDED — ${transaction.voucherNo || transaction._id?.toString().slice(-6)}`,
    message: `${req.user.name} voided voucher ${transaction.voucherNo || transaction._id?.toString().slice(-6)}. Reason: ${voidReason}`,
    icon: '🔴',
    link: voidedLink,
    severity: 'error',
    userId: req.user._id,
  });
  invalidateDashboardCache();
  dispatchWebhookEvent('transaction.voided', {
    id: transaction._id,
    voucherNo: transaction.voucherNo,
    voucherType: transaction.voucherType,
    deletedBy: req.user?.name || 'System',
  });
  dispatchWebhookEvent('stock.updated', {
    voucherNo: transaction.voucherNo,
    voucherType: transaction.voucherType,
    reversed: true,
    storeLocation: transaction.storeLocation,
  });
  res.json({ message: 'Transaction moved to recycle bin and stock reversed.' });
});

const bulkDeleteTransactions = asyncHandler(async (req, res) => {
  // STRICT SECURITY: Only Developer and Admin can delete/void transactions.
  // Admin must have explicit authority granted by the System Developer/Owner.
  if (req.user?.role === 'developer') {
    // Unrestricted developer access
  } else if (req.user?.role === 'admin') {
    const Setting = require('../models/Setting');
    const settings = (req.user?.company ? await Setting.findOne({ company: req.user.company }) : null) || (await Setting.findOne());
    const adminAllowed = Boolean(settings?.allowAdminVoidDelete || settings?.rolePermissions?.voidTransactions?.admin);
    if (!adminAllowed) {
      res.status(403);
      throw new Error('Access denied — No privilege: System Developer/Owner has not granted Admin permission to void or delete transactions (voidTransactions).');
    }
  } else {
    res.status(403);
    throw new Error(`Access denied — No privilege: Your role (${req.user?.role || 'user'}) does not have permission to void or delete transactions.`);
  }

  const { ids, reason, password } = req.body || {};
  if (!ids?.length) { res.status(400); throw new Error('No ids provided'); }
  if (!password) {
    res.status(400);
    throw new Error('Passkey (password) is required to void or delete vouchers.');
  }
  const verifiedActor = await verifyUserPassword(req.user._id, password);
  if (!verifiedActor) {
    res.status(403);
    throw new Error('Incorrect passkey / password. Please re-enter your password to authorize voiding.');
  }
  const voidReason = String(reason || req.query?.reason || '').trim();
  if (!voidReason) {
    res.status(400);
    throw new Error('Please provide a reason for voiding these vouchers.');
  }

  const transactions = await StockTransaction.find({ _id: { $in: ids } });
  for (const transaction of transactions) {
    const direction = transaction.type || VOUCHER_DIRECTION[transaction.voucherType];
    if (transaction.stockApplied) {
      const items = transaction.items?.length
        ? transaction.items
        : [{ material: transaction.material, quantity: transaction.quantity, storeLocation: transaction.storeLocation }];
      try {
        await reverseStockMovement(items, direction, null, {
          defaultStore: transaction.storeLocation,
          ignoreMissing: true,
        });
      } catch (err) {
        console.warn(`[bulkDeleteTransactions] Stock reversal warning for voucher ${transaction.voucherNo}:`, err.message);
      }
      transaction.stockApplied = false;
    }
    const now = new Date();
    transaction.status = 'voided';
    transaction.voidReason = voidReason;
    if (!transaction.reason) transaction.reason = voidReason;
    transaction.voidedBy = req.user?._id;
    transaction.voidedAt = now;
    transaction.deletedAt = now;
    transaction.deletedBy = req.user?.name || 'System';
    transaction.deletedFrom = 'transactions';
    transaction.trail = transaction.trail || [];
    transaction.trail.push({
      action: 'voided',
      by: req.user?._id,
      byName: req.user?.name || 'System',
      byRole: req.user?.role || '',
      note: voidReason,
    });
    await transaction.save();
  }

  try {
    const SalesRecord = require('../models/SalesRecord');
    await SalesRecord.updateMany(
      { stockTransaction: { $in: ids } },
      { $set: { deletedAt: new Date(), deletedBy: req.user?.name || 'System', deletedFrom: 'transactions' } }
    );
  } catch { }

  invalidateDashboardCache();
  res.json({ message: `${ids.length} transaction(s) moved to recycle bin.` });
});

const restoreTransaction = asyncHandler(async (req, res) => {
  // STRICT SECURITY: Only System Developer & Owner can restore transactions
  if (req.user?.role !== 'developer') {
    res.status(403);
    throw new Error('Access denied: Only the System Developer & Owner can restore transactions from the Recycle Bin.');
  }

  const transaction = await StockTransaction.findById(req.params.id);
  if (!transaction) { res.status(404); throw new Error('Transaction not found'); }

  const direction = transaction.type || VOUCHER_DIRECTION[transaction.voucherType];
  if (!transaction.stockApplied) {
    const items = transaction.items?.length
      ? transaction.items
      : [{ material: transaction.material, quantity: transaction.quantity, storeLocation: transaction.storeLocation }];

    if (direction === 'out') {
      const val = await validateStockForReduction(items, transaction.storeLocation);
      if (!val.valid) {
        res.status(400);
        throw new Error(val.error);
      }
    }

    await applyStockMovement(items, direction, null, {
      defaultStore: transaction.storeLocation,
      updateWac: ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment'].includes(transaction.voucherType),
    });
    transaction.stockApplied = true;
  }

  // If status was voided, reset to pending
  if (transaction.status === 'voided') {
    transaction.status = 'pending';
    transaction.trail = transaction.trail || [];
    transaction.trail.push({
      action: 'restored',
      by: req.user._id,
      byName: req.user.name,
      byRole: req.user.role,
      note: 'Restored from Recycle Bin by System Developer & Owner',
    });
  }

  transaction.deletedAt = null;
  transaction.deletedBy = null;
  transaction.deletedFrom = null;
  await transaction.save();

  invalidateDashboardCache();
  res.json({ message: 'Transaction restored and stock re-applied.', transaction });
});

const permanentDeleteTransaction = asyncHandler(async (req, res) => {
  const transaction = await StockTransaction.findById(req.params.id);
  if (!transaction) { res.status(404); throw new Error('Transaction not found'); }
  try {
    const SalesRecord = require('../models/SalesRecord');
    await SalesRecord.deleteMany({ stockTransaction: transaction._id });
  } catch { }
  await transaction.deleteOne();
  invalidateDashboardCache();
  res.json({ message: 'Transaction permanently deleted.' });
});


// ── GET /api/transactions/summary ────────────────────────────────────
const getVoucherSummary = asyncHandler(async (req, res) => {
  const { from, to, voucherType } = req.query;
  const match = { deletedAt: null, status: { $nin: ['voided', 'deleted'] }, isVoided: { $ne: true } };
  if (voucherType) match.voucherType = voucherType;
  if (from || to) {
    match.date = {};
    if (from) match.date.$gte = new Date(from);
    if (to) match.date.$lte = new Date(new Date(to).setHours(23, 59, 59, 999));
  }

  const summary = await StockTransaction.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$voucherType',
        count: { $sum: 1 },
        totalAmount: { $sum: '$totalAmount' },
        totalQty: { $sum: '$quantity' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  res.json(summary);
});

// ── POST /api/transactions/:id/advance ───────────────────────────────
const advanceTransaction = asyncHandler(async (req, res) => {
  const { action, password, note = '' } = req.body;
  if (!password) { res.status(400); throw new Error('Password is required. Please enter your login password to authorize this action.'); }

  const actor = await verifyUserPassword(req.user._id, password);
  if (!actor) { res.status(403); throw new Error('Incorrect password. Please re-enter your password to proceed.'); }

  const txn = await StockTransaction.findById(req.params.id);
  if (!txn) { res.status(404); throw new Error('Transaction not found'); }

  const actionCapMap = {
    check: 'checkReview',
    approve: 'approveGoods',
    post: 'postLedger',
    void: 'voidTransactions',
  };

  const cap = actionCapMap[action];
  if (!cap) { res.status(400); throw new Error(`Unknown action: ${action}`); }

  const transitions = {
    check: { from: ['pending'], to: 'checked' },
    approve: { from: ['checked', 'pending'], to: 'approved' },
    post: { from: ['approved', 'checked', 'pending'], to: 'posted' },
    void: { from: ['pending', 'checked', 'approved', 'posted'], to: 'voided' },
  };

  const rule = transitions[action];
  if (!rule.from.includes(txn.status)) {
    res.status(400);
    throw new Error(`Cannot ${action} a voucher that is currently "${txn.status}"`);
  }

  const isSaleTxn = ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales'].includes(txn.voucherType);
  const saleModuleCap = ['credit_sale', 'credit_sales'].includes(txn.voucherType) ? 'creditSales' : 'cashSales';
  const companyScopeId = txn.company || req.user?.company;
  let allowed = await hasPermission(actor, cap, null, companyScopeId);
  if (!allowed && isSaleTxn && ['check', 'approve', 'post'].includes(action)) {
    allowed =
      (await hasPermission(actor, saleModuleCap, 'create', companyScopeId)) ||
      (await hasPermission(actor, saleModuleCap, 'approve', companyScopeId)) ||
      (await hasPermission(actor, saleModuleCap, 'edit', companyScopeId));
  }
  if (!allowed) {
    res.status(403);
    throw new Error(`Access denied — No privilege: Your role (${actor.role}) does not have "${cap}" permission to ${action} vouchers.`);
  }

  // STRICT SECURITY: Voiding can only be performed by Developer and authorized Admin
  if (action === 'void') {
    if (!note || !String(note).trim()) {
      res.status(400);
      throw new Error('Please provide a reason for voiding this transaction.');
    }
    if (actor.role === 'developer') {
      // Unrestricted developer access
    } else if (actor.role === 'admin') {
      const Setting = require('../models/Setting');
      const companyScope = txn.company || actor.company || req.user?.company;
      const settings = (companyScope ? await Setting.findOne({ company: companyScope }) : null) || (await Setting.findOne());
      const adminAllowed = Boolean(settings?.allowAdminVoidDelete || settings?.rolePermissions?.voidTransactions?.admin);
      if (!adminAllowed) {
        res.status(403);
        throw new Error('Access denied — No privilege: System Developer/Owner has not granted Admin permission to void transactions (voidTransactions).');
      }
    } else {
      res.status(403);
      throw new Error(`Access denied — No privilege: Your role (${actor.role}) does not have permission to void or delete transactions.`);
    }
  }

  // Anti-self-approval rule (Segregation of Duties — not required for Cash/Credit Sales preparer)
  if (!isSaleTxn && (action === 'approve' || action === 'check')) {
    const creatorId = txn.performedBy?._id?.toString() || txn.performedBy?.toString();
    if (creatorId && creatorId === actor._id.toString() && actor.role !== 'developer') {
      res.status(403);
      throw new Error(`Segregation of Duties Violation: You cannot ${action} a voucher that you prepared. An independent administrator must review and ${action}.`);
    }
  }

  if (!isSaleTxn && action === 'post') {
    const creatorId = txn.performedBy?._id?.toString() || txn.performedBy?.toString();
    if (creatorId && creatorId === actor._id.toString() && !['developer', 'admin'].includes(actor.role)) {
      res.status(403);
      throw new Error('Segregation of Duties Violation: You cannot post a voucher that you prepared. An authorized reviewer must post it.');
    }
  }

  const prev = txn.status;
  txn.status = rule.to;
  txn.trail = txn.trail || [];
  txn.trail.push({ action: rule.to, by: actor._id, byName: actor.name, byRole: actor.role, note });

  if (action === 'check') { txn.checkedBy = actor._id; txn.checkedAt = new Date(); }
  if (action === 'approve') { txn.approvedBy = actor._id; txn.approvedAt = new Date(); }
  if (action === 'post') { txn.postedBy = actor._id; txn.postedAt = new Date(); }

  // ── STOCK IMPACT RULES ────────────────────────────────────────────
  // STRICT RULE: GRVs, Adjustments, and Stock Vouchers ONLY affect stock balance upon APPROVAL or POSTING.
  // Checking/reviewing a voucher does NOT affect stock balance.
  // When an approval takes place ('approve' or 'post'), stock is atomically applied to currentStock and storeBalances.
  // Duplicate-update protection: if txn.stockApplied is already true, it is not re-applied.
  // VOIDED   → reverse stock movement and set stockApplied = false.
  const direction = txn.type || VOUCHER_DIRECTION[txn.voucherType];
  const stockItems = txn.items?.length
    ? txn.items
    : [{ material: txn.material, quantity: txn.quantity, unitCost: txn.unitCost, storeLocation: txn.storeLocation }];

  if (['approve', 'post'].includes(action)) {
    // Apply stock only upon approval or posting
    if (!txn.stockApplied) {
      if (direction === 'out') {
        const val = await validateStockForReduction(stockItems, txn.storeLocation);
        if (!val.valid) {
          res.status(400);
          throw new Error(val.error);
        }
      }
      await applyStockMovement(stockItems, direction, null, {
        defaultStore: txn.storeLocation,
        updateWac: ['cash_grv', 'credit_grv', 'fresh_bazaar', 'pos_adjustment', 'psav'].includes(txn.voucherType),
      });
      txn.stockApplied = true;
    }
  }

  if (action === 'void') {
    const voidReasonText = String(note || '').trim();
    txn.voidReason = voidReasonText;
    if (!txn.reason) txn.reason = voidReasonText;
    txn.voidedBy = actor._id;
    txn.voidedAt = new Date();

    // Only reverse stock if it was actually applied to inventory
    if (txn.stockApplied) {
      try {
        await reverseStockMovement(stockItems, direction, null, {
          defaultStore: txn.storeLocation,
          ignoreMissing: true,
        });
      } catch (err) {
        console.warn(`[advanceTransaction:void] Stock reversal warning for voucher ${txn.voucherNo}:`, err.message);
      }
      txn.stockApplied = false;
    }
    // Keep voided transaction visible at its destination with status 'voided' (do not hide via deletedAt).
    // Soft-delete any companion SalesRecord so Dashboard totals still exclude voided sales.
    try {
      const SalesRecord = require('../models/SalesRecord');
      await SalesRecord.updateMany(
        { stockTransaction: txn._id },
        { $set: { deletedAt: new Date(), deletedBy: actor.name || 'System', deletedFrom: 'transactions' } }
      );
    } catch { }
  }

  await txn.save();
  invalidateDashboardCache();

  const populated = await StockTransaction.findById(txn._id)
    .populate('material', 'name code unit unitCost category currentStock storeLocation')
    .populate('items.material', 'name code unit unitCost category currentStock storeLocation')
    .populate('supplier', 'name tin contactPerson phone address')
    .populate('performedBy checkedBy approvedBy postedBy voidedBy', 'name role email');

  tg.notifyTransactionAdvanced(populated, action, actor);
  const isSaleVoucher = ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales'].includes(populated.voucherType);
  const resolveVoucherDestination = (doc) => {
    const vt = String(doc?.voucherType || '').toLowerCase();
    let base = '/transactions';
    if (vt === 'cash_grv') base = '/transactions/cash-grv';
    else if (vt === 'credit_grv') base = '/transactions/credit-grv';
    else if (vt === 'pos_adjustment' || vt === 'psav') base = '/transactions/pos-adjustment';
    else if (vt === 'neg_adjustment' || vt === 'nsav') base = '/transactions/neg-adjustment';
    else if (vt === 'disposal') base = '/transactions/disposal';
    else if (vt === 'credit_sale' || vt === 'credit_sales') {
      base = ['approve', 'post', 'void'].includes(action) ? '/sub-system/sales-marketing/credit-sales' : '/sales/credit';
    } else if (vt === 'cash_sale' || vt === 'cash_sales') {
      base = ['approve', 'post', 'void'].includes(action) ? '/sub-system/sales-marketing/cash-sales' : '/sales/cash';
    }
    const vNo = doc?.voucherNo ? `?voucher=${encodeURIComponent(doc.voucherNo)}` : '';
    return `${base}${vNo}`;
  };
  const voucherTargetLink = resolveVoucherDestination(populated);
  const voidReasonSuffix = action === 'void' && populated.voidReason ? ` Reason: ${populated.voidReason}` : '';

  if (['void', 'approve', 'post', 'check'].includes(action)) {
    notify.push({
      type: 'transaction',
      title: action === 'void'
        ? `Voucher VOIDED — ${populated.voucherNo || 'Voucher'}`
        : `Voucher ${action.toUpperCase()}${action.endsWith('e') ? 'D' : (action.endsWith('k') ? 'ED' : 'ED')}`,
      message: `${actor.name} ${action}ed ${populated.voucherNo || 'voucher'}.${voidReasonSuffix}`,
      icon: action === 'void' ? '🔴' : (action === 'post' ? '✅' : (action === 'approve' ? '🟣' : '👁️')),
      link: voucherTargetLink,
      severity: action === 'void' ? 'error' : 'success',
      userId: actor._id
    });

    // Notify the voucher creator about the approval/void progress
    const creatorId = populated.performedBy?._id?.toString() || populated.performedBy?.toString();
    if (creatorId && creatorId !== actor._id.toString()) {
      notify.push({
        type: 'transaction',
        title: action === 'void'
          ? `Voucher VOIDED — ${populated.voucherNo || 'Voucher'}`
          : `Voucher ${action.toUpperCase()}`,
        message: `${actor.name} (${actor.role}) has ${action}ed your ${isSaleVoucher ? (populated.voucherType === 'credit_sale' ? 'Credit Sale' : 'Cash Sale') : 'voucher'} ${populated.voucherNo || ''}.${voidReasonSuffix}`,
        icon: action === 'void' ? '🔴' : (action === 'post' ? '✅' : (action === 'approve' ? '🟣' : '👁️')),
        link: voucherTargetLink,
        severity: action === 'void' ? 'error' : 'success',
        userId: creatorId,
      });
    }
  }
  if (action === 'approve' || action === 'post' || action === 'void') {
    dispatchWebhookEvent(action === 'void' ? 'transaction.voided' : 'transaction.approved', {
      id: populated._id,
      voucherNo: populated.voucherNo,
      voucherType: populated.voucherType,
      previousStatus: prev,
      newStatus: rule.to,
      actor: actor?.name || '',
    });
    if (populated.stockApplied) {
      dispatchWebhookEvent('stock.updated', {
        voucherNo: populated.voucherNo,
        voucherType: populated.voucherType,
        status: rule.to,
        storeLocation: populated.storeLocation,
      });
    }
  }
  res.json({ message: `Voucher moved from "${prev}" → "${rule.to}"`, transaction: populated });
});


// ── HELPER: Match imported sales item to Product (with recipe) or RawMaterial (direct item) ──
const findMatchingStockItem = async (codeStr, nameStr) => {
  const Product = require('../models/Product');
  const RawMaterial = require('../models/RawMaterial');
  const escapeRegex = (s) => (s ? String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '');

  const normCode = (codeStr || '').trim();
  const cleanCode = normCode.replace(/[-_\s]+$/, '').trim();
  const normName = (nameStr || '').trim();

  // 1. Check RawMaterial by exact or cleaned article code FIRST (inventory items)
  let material = null;
  if (normCode) {
    const escapedCode = escapeRegex(cleanCode || normCode);
    material = await RawMaterial.findOne({
      deletedAt: null,
      $or: [
        { code: { $regex: `^${escapedCode}-*$`, $options: 'i' } },
        { barcode: { $regex: `^${escapedCode}$`, $options: 'i' } },
      ],
    });
  }

  // 2. Check Product by code
  let product = null;
  if (normCode) {
    const escapedCode = escapeRegex(cleanCode || normCode);
    product = await Product.findOne({
      isActive: true,
      deletedAt: null,
      code: { $regex: `^${escapedCode}-*$`, $options: 'i' },
    }).populate({ path: 'ingredients.material', model: 'RawMaterial' });
  }

  // If Product exists and has recipe ingredients, prioritize recipe product
  if (product && Array.isArray(product.ingredients) && product.ingredients.length > 0) {
    return {
      type: 'recipe_product',
      product,
      material: null,
      ingredients: product.ingredients,
    };
  }

  // If direct material was found by article code, return direct material
  if (material) {
    return {
      type: 'direct_material',
      product: product || null,
      material,
      ingredients: [],
    };
  }

  // 3. Fallback: Search by item name if not matched by code
  if (normName) {
    product = await Product.findOne({
      isActive: true,
      deletedAt: null,
      name: new RegExp(`^${escapeRegex(normName)}$`, 'i'),
    }).populate({ path: 'ingredients.material', model: 'RawMaterial' });

    if (product && Array.isArray(product.ingredients) && product.ingredients.length > 0) {
      return {
        type: 'recipe_product',
        product,
        material: null,
        ingredients: product.ingredients,
      };
    }

    material = await RawMaterial.findOne({
      deletedAt: null,
      name: new RegExp(`^${escapeRegex(normName)}$`, 'i'),
    });
    if (material) {
      return {
        type: 'direct_material',
        product: product || null,
        material,
        ingredients: [],
      };
    }
  }

  // 4. Fuzzy fallback by term
  if (normCode || normName) {
    const term = escapeRegex(cleanCode || normCode || normName);
    material = await RawMaterial.findOne({
      deletedAt: null,
      $or: [
        { code: new RegExp(`^${term}`, 'i') },
        { name: new RegExp(`^${term}`, 'i') },
      ],
    });
    if (material) {
      return {
        type: 'direct_material',
        product: null,
        material,
        ingredients: [],
      };
    }
  }

  if (product) {
    return {
      type: 'product_no_recipe',
      product,
      material: null,
      ingredients: [],
    };
  }

  return {
    type: 'unmatched',
    product: null,
    material: null,
    ingredients: [],
  };
};

// ── BATCH HELPER: Preload RawMaterials & Products once for fast O(1) matching ──
const createBatchStockMatcher = async () => {
  const Product = require('../models/Product');
  const RawMaterial = require('../models/RawMaterial');

  const [allMaterials, allProducts] = await Promise.all([
    RawMaterial.find({ deletedAt: null }).lean(),
    Product.find({ isActive: true, deletedAt: null })
      .populate({ path: 'ingredients.material', model: 'RawMaterial' })
      .lean(),
  ]);

  const normCodeKey = (val) => String(val || '').trim().replace(/-+$/, '').toLowerCase();
  const cleanLookupCode = (val) => String(val || '').trim().replace(/[-_\s]+$/, '').trim().toLowerCase();

  const materialById = new Map();
  const materialByCode = new Map();
  const materialByBarcode = new Map();
  const materialByName = new Map();

  for (const m of allMaterials) {
    materialById.set(String(m._id), m);
    const ck = normCodeKey(m.code);
    if (ck && !materialByCode.has(ck)) materialByCode.set(ck, m);
    const bk = String(m.barcode || '').trim().toLowerCase();
    if (bk && !materialByBarcode.has(bk)) materialByBarcode.set(bk, m);
    const nk = String(m.name || '').trim().toLowerCase();
    if (nk && !materialByName.has(nk)) materialByName.set(nk, m);
  }

  const productByCode = new Map();
  const productByName = new Map();

  for (const p of allProducts) {
    const ck = normCodeKey(p.code);
    if (ck && !productByCode.has(ck)) productByCode.set(ck, p);
    const nk = String(p.name || '').trim().toLowerCase();
    if (nk && !productByName.has(nk)) productByName.set(nk, p);
  }

  const matchItem = (codeStr, nameStr) => {
    const normCode = (codeStr || '').trim();
    const cleanCode = cleanLookupCode(normCode);
    const normName = (nameStr || '').trim();
    const nameKey = normName.toLowerCase();
    const codeKey = cleanCode || normCode.toLowerCase();

    let material = null;
    if (normCode) {
      material = materialByCode.get(codeKey) || materialByBarcode.get(codeKey) || null;
    }

    let product = null;
    if (normCode) {
      product = productByCode.get(codeKey) || null;
    }

    if (product && Array.isArray(product.ingredients) && product.ingredients.length > 0) {
      return {
        type: 'recipe_product',
        product,
        material: null,
        ingredients: product.ingredients,
      };
    }

    if (material) {
      return {
        type: 'direct_material',
        product: product || null,
        material,
        ingredients: [],
      };
    }

    if (normName) {
      product = productByName.get(nameKey) || null;
      if (product && Array.isArray(product.ingredients) && product.ingredients.length > 0) {
        return {
          type: 'recipe_product',
          product,
          material: null,
          ingredients: product.ingredients,
        };
      }

      material = materialByName.get(nameKey) || null;
      if (material) {
        return {
          type: 'direct_material',
          product: product || null,
          material,
          ingredients: [],
        };
      }
    }

    if (normCode || normName) {
      const term = codeKey || nameKey;
      material =
        allMaterials.find((m) => {
          const mc = String(m.code || '').toLowerCase();
          const mn = String(m.name || '').toLowerCase();
          return mc.startsWith(term) || mn.startsWith(term);
        }) || null;

      if (material) {
        return {
          type: 'direct_material',
          product: null,
          material,
          ingredients: [],
        };
      }
    }

    if (product) {
      return {
        type: 'product_no_recipe',
        product,
        material: null,
        ingredients: [],
      };
    }

    return {
      type: 'unmatched',
      product: null,
      material: null,
      ingredients: [],
    };
  };

  return { matchItem, materialById };
};

// ── POST /api/transactions/check-sales-stock ─────────────────────────
// Pre-checks imported sales lines against real stock balances by item code and name
const checkSalesStock = asyncHandler(async (req, res) => {
  const { sales, storeLocation = 'Main Store' } = req.body;
  if (!sales || !Array.isArray(sales)) {
    res.status(400);
    throw new Error('No sales lines provided for stock balance check');
  }

  const RawMaterial = require('../models/RawMaterial');
  const { getStoreStock, normalizeStore, isNegativeStockAllowed } = require('../utils/stockBalanceHelper');
  const targetStore = normalizeStore(storeLocation);
  const [, { matchItem, materialById }] = await Promise.all([
    isNegativeStockAllowed(),
    createBatchStockMatcher(),
  ]);

  let matchedCount = 0;
  let unmatchedCount = 0;
  let inStockCount = 0;
  let insufficientCount = 0;

  const checkedLines = [];

  for (let i = 0; i < sales.length; i++) {
    const sale = sales[i];
    const codeStr = (sale.productCode || sale.code || '').trim();
    const nameStr = (sale.productName || sale.name || '').trim();
    const qty = Math.max(0.001, Number(sale.quantity || sale.qty) || 1);
    const revenue = Number(sale.revenue || sale.totalAmt || sale.total) || 0;
    const unitPrice = Number(sale.unitPrice || sale.avgAmt || sale.price) || 0;

    if (!codeStr && !nameStr) continue;

    const match = matchItem(codeStr, nameStr);

    let stockInfo = {
      isMatched: false,
      matchType: match.type,
      matchedItemId: null,
      matchedItemCode: null,
      matchedItemName: null,
      unit: 'Pcs',
      unitCost: 0,
      openingBalance: 0,
      availableStock: 0,
      itemsSoldOut: qty,
      deductQuantity: qty,
      stockBalance: 0,
      remainingStock: 0,
      isSufficient: false,
      status: 'unmatched',
      ingredients: [],
    };

    if (match.type === 'direct_material' && match.material) {
      const mat = match.material;
      const available = getStoreStock(mat, targetStore);
      const remaining = Math.round((available - qty) * 10000) / 10000;
      const isSufficient = available >= qty;

      const totalCost = Math.round((mat.unitCost || 0) * qty * 100) / 100;
      const catalogSellingPrice = Number(mat.sellingPrice) > 0
        ? Number(mat.sellingPrice)
        : (Number(match.product?.sellingPrice) > 0 ? Number(match.product.sellingPrice) : 0);
      const lineRev = revenue > 0
        ? revenue
        : (unitPrice > 0 ? unitPrice * qty : (catalogSellingPrice > 0 ? catalogSellingPrice * qty : 0));
      const grossProfit = Math.round((lineRev - totalCost) * 100) / 100;
      const profitMargin = lineRev > 0 ? Math.round(((lineRev - totalCost) / lineRev) * 1000) / 10 : 0;

      matchedCount++;
      if (isSufficient) {
        inStockCount++;
      } else {
        insufficientCount++;
      }

      stockInfo = {
        isMatched: true,
        matchType: 'direct_material',
        matchedItemId: mat._id,
        matchedItemCode: mat.code,
        matchedItemName: mat.name,
        unit: mat.unit || 'pcs',
        unitCost: mat.unitCost || 0,
        sellingPrice: catalogSellingPrice,
        totalCost,
        revenue: lineRev,
        grossProfit,
        profitMargin,
        openingBalance: available,
        availableStock: available,
        itemsSoldOut: qty,
        deductQuantity: qty,
        stockBalance: remaining,
        remainingStock: remaining,
        isSufficient,
        status: isSufficient
          ? (remaining <= (mat.reorderLevel || 10) ? 'low_stock' : 'in_stock')
          : 'negative_approved', // Negative balance approved on!
        ingredients: [],
      };
    } else if (match.type === 'recipe_product' && match.product) {
      const prod = match.product;
      const ingResults = [];
      let allIngSufficient = true;

      for (const ing of match.ingredients) {
        let mat = ing.material;
        if (mat && typeof mat === 'object' && mat._id) {
          // already populated
        } else if (mat) {
          mat = materialById.get(String(mat)) || null;
        } else if (ing._doc?.material) {
          mat = materialById.get(String(ing._doc.material)) || await RawMaterial.findById(ing._doc.material).lean();
        }
        if (!mat) continue;

        const reqQty = Math.round(ing.quantity * qty * 10000) / 10000;
        const available = getStoreStock(mat, targetStore);
        const remaining = Math.round((available - reqQty) * 10000) / 10000;
        const ingSufficient = available >= reqQty;
        if (!ingSufficient) allIngSufficient = false;

        ingResults.push({
          materialId: mat._id,
          code: mat.code,
          name: mat.name,
          unit: mat.unit,
          unitCost: mat.unitCost || 0,
          totalCost: Math.round((mat.unitCost || 0) * reqQty * 100) / 100,
          openingBalance: available,
          availableStock: available,
          itemsSoldOut: reqQty,
          requiredQuantity: reqQty,
          stockBalance: remaining,
          remainingStock: remaining,
          isSufficient: ingSufficient,
        });
      }

      const totalCost = Math.round(ingResults.reduce((s, ing) => s + (ing.unitCost * ing.requiredQuantity), 0) * 100) / 100;
      const lineRev = revenue > 0 ? revenue : (unitPrice > 0 ? unitPrice * qty : (prod.sellingPrice ? prod.sellingPrice * qty : 0));
      const grossProfit = Math.round((lineRev - totalCost) * 100) / 100;
      const profitMargin = lineRev > 0 ? Math.round(((lineRev - totalCost) / lineRev) * 1000) / 10 : 0;

      matchedCount++;
      if (allIngSufficient) {
        inStockCount++;
      } else {
        insufficientCount++;
      }

      stockInfo = {
        isMatched: true,
        matchType: 'recipe_product',
        matchedItemId: prod._id,
        matchedItemCode: prod.code,
        matchedItemName: prod.name,
        unit: prod.uom || 'Pcs',
        unitCost: prod.sellingPrice || 0,
        recipeCost: totalCost,
        totalCost,
        revenue: lineRev,
        grossProfit,
        profitMargin,
        openingBalance: null,
        availableStock: null,
        itemsSoldOut: qty,
        deductQuantity: qty,
        stockBalance: null,
        remainingStock: null,
        isSufficient: allIngSufficient,
        status: allIngSufficient ? 'in_stock' : 'negative_approved', // Negative balance approved on!
        ingredients: ingResults,
      };
    } else {
      unmatchedCount++;
    }

    checkedLines.push({
      lineIndex: i,
      productCode: codeStr,
      productName: nameStr,
      quantity: qty,
      revenue,
      unitPrice,
      stock: stockInfo,
    });
  }

  const totalRevenue = Math.round(checkedLines.reduce((s, l) => s + (l.revenue || 0), 0) * 100) / 100;
  const totalCost = Math.round(checkedLines.reduce((s, l) => s + (l.stock?.totalCost || 0), 0) * 100) / 100;
  const totalGrossProfit = Math.round((totalRevenue - totalCost) * 100) / 100;
  const overallMargin = totalRevenue > 0 ? Math.round(((totalRevenue - totalCost) / totalRevenue) * 1000) / 10 : 0;
  const negativeCount = checkedLines.filter(l => l.stock?.isMatched && l.stock?.stockBalance < 0).length;

  res.json({
    totalLines: checkedLines.length,
    storeLocation: targetStore,
    matchedCount,
    unmatchedCount,
    inStockCount,
    insufficientCount,
    negativeCount,
    totalRevenue,
    totalCost,
    totalGrossProfit,
    overallMargin,
    allowNegativeStock: true,
    lines: checkedLines,
  });
});

// ── POST /api/transactions/import-sales ──────────────────────────────
// Interlinks imported sales transactions with real stock balance, splitting by
// transaction/article code & issued/prepared date so each gets its own voucher
// document and fiscal bill statement.
const importSales = asyncHandler(async (req, res) => {
  const {
    sales,
    notes,
    reference,
    saleDate,
    storeLocation = 'Main Store',
    splitByCodeAndDate = true,
    taxRate: rawTaxRate = 15,
  } = req.body;
  if (!sales || !sales.length) {
    res.status(400);
    throw new Error('No sales data provided');
  }

  const RawMaterial = require('../models/RawMaterial');
  const SalesRecord = require('../models/SalesRecord');
  const { getStoreStock, normalizeStore } = require('../utils/stockBalanceHelper');
  const targetStore = normalizeStore(storeLocation);
  const tzOffset = getClientTimezoneOffset(req);
  const effectiveTaxRate = Number(rawTaxRate) >= 0 ? Number(rawTaxRate) : 15;
  const shouldSplit = splitByCodeAndDate !== false && splitByCodeAndDate !== 'false';

  const [{ matchItem, materialById }, cashSeqInfo, creditSeqInfo, nextFsStart] = await Promise.all([
    createBatchStockMatcher(),
    getNextVoucherSeq('cash_sale'),
    getNextVoucherSeq('credit_sale'),
    getNextFsSeq(),
  ]);

  let cashSeq = cashSeqInfo.nextSeq;
  let creditSeq = creditSeqInfo.nextSeq;
  let fsSeq = nextFsStart;

  // Running per-material balance in targetStore so consecutive split vouchers reflect exact sequential stock
  const runningStoreStock = new Map();
  const getRunningStock = (mat) => {
    const id = String(mat._id);
    if (!runningStoreStock.has(id)) {
      runningStoreStock.set(id, getStoreStock(mat, targetStore));
    }
    return runningStoreStock.get(id);
  };
  const deductRunningStock = (mat, qty) => {
    const id = String(mat._id);
    const before = getRunningStock(mat);
    const after = Math.round((before - qty) * 10000) / 10000;
    runningStoreStock.set(id, after);
    return { before, after };
  };

  // Group sales lines by (voucherType, docCode || articleCode, issueDate & time)
  const groupMap = new Map();
  const fallbackDateObj = resolveTransactionDate(saleDate, req);
  const fallbackDateKey = formatLocalDate(fallbackDateObj, tzOffset) || new Date().toISOString().slice(0, 10);

  sales.forEach((sale, idx) => {
    const nameStr = (sale.productName || sale.name || '').trim();
    const codeStr = (sale.productCode || sale.code || '').trim();
    if (!nameStr && !codeStr) return;

    const rowIsCredit =
      (req.body.voucherType === 'credit_sale' ||
        req.body.voucherCodePrefix === 'CrSV' ||
        req.body.paymentType === 'credit') &&
      req.body.voucherType !== 'auto'
        ? true
        : /^(CrSV|CRSV|credit)/i.test(sale.voucherCode || sale.voucherType || '');

    const rowVoucherType = rowIsCredit ? 'credit_sale' : 'cash_sale';
    const rawRowDate = sale.saleDate || sale.issueDate || sale.issuedDate || sale.preparedDate || saleDate || null;
    const rawRowTime = String(sale.saleTime || sale.issueTime || sale.time || req.body.time || '').trim();
    const rowReq = rawRowTime ? { ...req, body: { ...(req.body || {}), time: rawRowTime } } : req;
    const rowDateObj = rawRowDate ? resolveTransactionDate(rawRowDate, rowReq) : fallbackDateObj;
    const rowDateKey = formatLocalDate(rowDateObj, tzOffset) || fallbackDateKey;
    const rowTimeKey = rawRowTime || '';
    const docCode = String(sale.docNo || sale.invoiceNo || sale.voucherNo || sale.receiptNo || '').trim();

    const groupKey = shouldSplit
      ? `${rowVoucherType}:::${(docCode || codeStr || nameStr || idx).toLowerCase()}:::${rowDateKey}:::${rowTimeKey}`
      : 'ALL';

    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, {
        groupKey,
        voucherType: rowVoucherType,
        docCode: docCode || codeStr || nameStr || `TXN-${idx + 1}`,
        hasExplicitDocCode: Boolean(docCode),
        dateObj: rowDateObj,
        dateKey: rowDateKey,
        customerName: String(sale.customerName || req.body.customerName || '').trim(),
        customerTin: String(sale.tin || sale.customerTin || req.body.tin || '').trim(),
        rows: [],
      });
    }
    groupMap.get(groupKey).rows.push(sale);
  });

  if (groupMap.size === 0) {
    res.status(400);
    throw new Error('No valid sales lines found to import');
  }

  const totalMaterialDeductions = {}; // matId -> totalQty across all split vouchers
  const allSoldProducts = [];
  const notFound = [];
  const allDeductedDetails = [];
  const salesRecordsToInsert = [];
  const txnsToInsert = [];
  const populatedVouchersForResponse = [];

  for (const grp of groupMap.values()) {
    const grpDeductions = {}; // matId -> { qty, revenue, sellingPrice }
    const grpSaleLines = [];

    for (const sale of grp.rows) {
      const nameStr = (sale.productName || sale.name || '').trim();
      const codeStr = (sale.productCode || sale.code || '').trim();
      const qty = Math.max(0.001, Number(sale.quantity || sale.qty) || 1);
      const rev = Number(sale.revenue || sale.totalAmt || sale.total) || 0;
      const price = Number(sale.unitPrice || sale.avgAmt || sale.price) || 0;
      const lineIngredients = [];

      const match = matchItem(codeStr, nameStr);

      if (match.type === 'recipe_product' && match.product) {
        const product = match.product;
        let cogs = 0;

        for (const ing of match.ingredients) {
          let mat = ing.material;
          if (mat && typeof mat === 'object' && mat._id) {
            // already populated
          } else if (mat) {
            mat = materialById.get(String(mat)) || null;
          } else if (ing._doc?.material) {
            mat = materialById.get(String(ing._doc.material)) || await RawMaterial.findById(ing._doc.material).lean();
          }
          if (!mat) continue;

          const matId = mat._id.toString();
          const deductQty = ing.quantity * qty;
          const ingCost = (mat.unitCost || 0) * deductQty;
          cogs += ingCost;

          const { before: availStock, after: remStock } = deductRunningStock(mat, deductQty);

          totalMaterialDeductions[matId] = (totalMaterialDeductions[matId] || 0) + deductQty;
          if (!grpDeductions[matId]) grpDeductions[matId] = { qty: 0, revenue: 0, sellingPrice: 0 };
          grpDeductions[matId].qty += deductQty;

          lineIngredients.push({
            materialId: mat._id,
            materialName: mat.name,
            materialCode: mat.code || '',
            unit: mat.unit,
            quantityUsed: deductQty,
            unitCost: mat.unitCost || 0,
            totalCost: ingCost,
            storeLocation: targetStore,
            openingBalance: availStock,
            availableStock: availStock,
            stockBalance: remStock,
            remainingStock: remStock,
            finalStock: remStock,
          });
        }

        let lineRev = rev;
        if (lineRev <= 0) {
          if (price > 0) lineRev = price * qty;
          else if (product.sellingPrice > 0) lineRev = product.sellingPrice * qty;
        }
        const lineSellingPrice = qty > 0 ? (lineRev / qty) : (product.sellingPrice || 0);

        if (lineIngredients.length > 0 && grpDeductions[lineIngredients[0].materialId.toString()]) {
          grpDeductions[lineIngredients[0].materialId.toString()].revenue += lineRev;
          grpDeductions[lineIngredients[0].materialId.toString()].sellingPrice = lineSellingPrice;
        }

        const recordLine = {
          productName: product.name || nameStr,
          productCode: product.code || codeStr,
          articleCode: product.code || codeStr,
          articleName: product.name || nameStr,
          productId: product._id,
          category: product.category || 'General',
          parentCategory: product.parentCategory || 'Article',
          uom: product.uom || 'Pcs',
          quantitySold: qty,
          sellingPrice: lineSellingPrice,
          revenue: lineRev,
          cogs,
          grossProfit: lineRev - cogs,
          matchStatus: lineIngredients.length > 0 ? 'recipe_deducted' : 'no_recipe',
          ingredientsUsed: lineIngredients,
          openingBalance: lineIngredients.length > 0 ? lineIngredients[0].openingBalance : null,
          availableStock: lineIngredients.length > 0 ? lineIngredients[0].availableStock : null,
          stockBalance: lineIngredients.length > 0 ? lineIngredients[0].stockBalance : null,
          remainingStock: lineIngredients.length > 0 ? lineIngredients[0].remainingStock : null,
          finalStock: lineIngredients.length > 0 ? lineIngredients[0].finalStock : null,
          storeLocation: targetStore,
        };

        grpSaleLines.push(recordLine);
        allSoldProducts.push(recordLine);
        continue;
      }

      if (match.type === 'direct_material' && match.material) {
        const material = match.material;
        const matId = material._id.toString();
        const ingCost = (material.unitCost || 0) * qty;
        const { before: available, after: remaining } = deductRunningStock(material, qty);

        const catalogSellingPrice = Number(material.sellingPrice) > 0
          ? Number(material.sellingPrice)
          : (Number(match.product?.sellingPrice) > 0 ? Number(match.product.sellingPrice) : 0);
        let lineRev = rev;
        if (lineRev <= 0) {
          if (price > 0) lineRev = price * qty;
          else if (catalogSellingPrice > 0) lineRev = catalogSellingPrice * qty;
          else if (material.unitCost > 0) lineRev = material.unitCost * 1.35 * qty;
        }
        const lineSellingPrice = qty > 0 ? (lineRev / qty) : 0;

        totalMaterialDeductions[matId] = (totalMaterialDeductions[matId] || 0) + qty;
        if (!grpDeductions[matId]) grpDeductions[matId] = { qty: 0, revenue: 0, sellingPrice: 0 };
        grpDeductions[matId].qty += qty;
        grpDeductions[matId].revenue += lineRev;
        grpDeductions[matId].sellingPrice = lineSellingPrice;

        lineIngredients.push({
          materialId: material._id,
          materialName: material.name,
          materialCode: material.code || '',
          unit: material.unit,
          quantityUsed: qty,
          unitCost: material.unitCost || 0,
          totalCost: ingCost,
          storeLocation: targetStore,
          openingBalance: available,
          availableStock: available,
          stockBalance: remaining,
          remainingStock: remaining,
          finalStock: remaining,
        });

        const recordLine = {
          productName: material.name || nameStr,
          productCode: material.code || codeStr,
          articleCode: material.code || codeStr,
          articleName: material.name || nameStr,
          productId: match.product?._id || null,
          materialId: material._id,
          category: material.category || 'General',
          parentCategory: 'RAW',
          uom: material.unit || 'Pcs',
          quantitySold: qty,
          sellingPrice: lineSellingPrice,
          revenue: lineRev,
          cogs: ingCost,
          grossProfit: lineRev - ingCost,
          matchStatus: 'direct_material',
          ingredientsUsed: lineIngredients,
          openingBalance: available,
          availableStock: available,
          stockBalance: remaining,
          remainingStock: remaining,
          finalStock: remaining,
          storeLocation: targetStore,
        };

        grpSaleLines.push(recordLine);
        allSoldProducts.push(recordLine);
        continue;
      }

      // Unmatched product
      const identifier = nameStr || codeStr;
      notFound.push(identifier);

      let lineRev = rev;
      if (lineRev <= 0 && price > 0) lineRev = price * qty;
      const lineSellingPrice = qty > 0 ? (lineRev / qty) : price;

      const unmatchedLine = {
        productName: nameStr || codeStr,
        productCode: codeStr,
        productId: null,
        category: 'Unmatched',
        parentCategory: '—',
        uom: 'Pcs',
        quantitySold: qty,
        sellingPrice: lineSellingPrice,
        revenue: lineRev,
        cogs: 0,
        grossProfit: lineRev,
        matchStatus: 'unmatched',
        ingredientsUsed: [],
        availableStock: 0,
        remainingStock: 0,
        storeLocation: targetStore,
      };
      allSoldProducts.push(unmatchedLine);
    }

    const grpRevenue = Math.round(grpSaleLines.reduce((s, l) => s + (l.revenue || 0), 0) * 100) / 100;
    const grpCOGS = Math.round(grpSaleLines.reduce((s, l) => s + (l.cogs || 0), 0) * 100) / 100;
    const grpGrossProfit = Math.round((grpRevenue - grpCOGS) * 100) / 100;
    const grpProfitMargin = grpRevenue > 0 ? (grpGrossProfit / grpRevenue) * 100 : 0;

    // Build StockTransaction items for this split group
    const grpResolvedItems = [];
    for (const [matId, info] of Object.entries(grpDeductions)) {
      const qty = Math.round(info.qty * 10000) / 10000;
      if (qty <= 0) continue;
      const safeQty = Math.max(0.001, qty);
      const mat = materialById.get(matId) || await RawMaterial.findById(matId).lean();
      if (!mat) continue;

      const afterBal = getRunningStock(mat);
      const beforeBal = Math.round((afterBal + safeQty) * 10000) / 10000;
      const lineRevenue = Math.round((info.revenue || 0) * 100) / 100;
      const lineSellPrice = info.sellingPrice > 0
        ? info.sellingPrice
        : (safeQty > 0 && lineRevenue > 0 ? lineRevenue / safeQty : (Number(mat.sellingPrice) || Number(mat.unitCost) || 0));
      const lineSubTotal = effectiveTaxRate > 0
        ? Number((lineRevenue / (1 + effectiveTaxRate / 100)).toFixed(2))
        : lineRevenue;
      const lineTaxAmt = Number((lineRevenue - lineSubTotal).toFixed(2));

      grpResolvedItems.push({
        material: mat._id,
        materialName: mat.name,
        materialCode: mat.code || '',
        quantity: safeQty,
        unit: mat.unit || 'Pcs',
        unitCost: mat.unitCost || 0,
        totalCost: Math.round((mat.unitCost || 0) * safeQty * 100) / 100,
        sellingPrice: Math.round(lineSellPrice * 100) / 100,
        totalRevenue: lineRevenue,
        subTotal: lineSubTotal,
        taxRate: effectiveTaxRate,
        taxAmount: lineTaxAmt,
        storeLocation: targetStore,
        openingBalance: beforeBal,
        initialStock: beforeBal,
        itemsSoldOut: safeQty,
        stockBalance: afterBal,
        finalStock: afterBal,
        _doc: mat,
      });

      allDeductedDetails.push({
        materialName: mat.name,
        materialCode: mat.code || '',
        unit: mat.unit || 'Pcs',
        openingBalance: beforeBal,
        itemsSoldOut: safeQty,
        quantityDeducted: safeQty,
        stockBalance: afterBal,
        initialStock: beforeBal,
        finalStock: afterBal,
        storeLocation: targetStore,
        totalCost: Math.round((mat.unitCost || 0) * safeQty * 100) / 100,
      });
    }

    const salesRecordId = new mongoose.Types.ObjectId();
    let txnId = null;
    let assignedVoucherNo = '';

    if (grpResolvedItems.length > 0) {
      const isCreditGrp = grp.voucherType === 'credit_sale';
      assignedVoucherNo = isCreditGrp
        ? `${creditSeqInfo.prefix}-${String(creditSeq++).padStart(5, '0')}`
        : `${cashSeqInfo.prefix}-${String(cashSeq++).padStart(5, '0')}`;
      const assignedFsNumber = fsSeq++;
      const assignedFsNo = `FS No.${String(assignedFsNumber).padStart(8, '0')}`;

      const grpSubTotal = effectiveTaxRate > 0
        ? Number((grpRevenue / (1 + effectiveTaxRate / 100)).toFixed(2))
        : grpRevenue;
      const grpVatAmount = Number((grpRevenue - grpSubTotal).toFixed(2));

      txnId = new mongoose.Types.ObjectId();
      const txnRef = shouldSplit
        ? (grp.hasExplicitDocCode
            ? `${grp.docCode} — ${grp.dateKey}`
            : `${grp.docCode} (${grp.dateKey})`)
        : (reference || assignedVoucherNo);

      const txnDoc = {
        _id: txnId,
        voucherType: grp.voucherType,
        voucherNo: assignedVoucherNo,
        type: 'out',
        paymentType: isCreditGrp ? 'credit' : 'cash',
        paymentStatus: isCreditGrp ? 'unpaid' : 'paid',
        amountPaid: isCreditGrp ? 0 : grpRevenue,
        customerName: grp.customerName || 'Walk-in Customer',
        tin: grp.customerTin || '',
        fsNo: assignedFsNo,
        fsNumber: assignedFsNumber,
        mrc: 'SPM00000189',
        taxRate: effectiveTaxRate,
        isVatInclusive: true,
        subTotal: grpSubTotal,
        taxableAmount: grpSubTotal,
        vatAmount: grpVatAmount,
        taxAmount: grpVatAmount,
        items: grpResolvedItems.map((item) => ({
          material: item.material,
          articleCode: item.materialCode || '',
          articleName: item.materialName || '',
          materialCode: item.materialCode || '',
          materialName: item.materialName || '',
          quantity: item.quantity,
          uom: item.unit || 'Pcs',
          unitCost: item.unitCost,
          totalCost: item.totalCost,
          sellingPrice: item.sellingPrice,
          totalRevenue: item.totalRevenue,
          subTotal: item.subTotal,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount,
          storeLocation: item.storeLocation || targetStore,
          openingBalance: item.openingBalance,
          initialStock: item.initialStock,
          availableStock: item.openingBalance,
          itemsSoldOut: item.itemsSoldOut,
          deductQuantity: item.quantity,
          stockBalance: item.stockBalance,
          finalStock: item.finalStock,
          remainingStock: item.stockBalance,
        })),
        material: grpResolvedItems[0].material,
        quantity: grpResolvedItems[0].quantity,
        unitCost: grpResolvedItems[0].unitCost,
        storeLocation: targetStore,
        consigneeUnit: targetStore,
        reason: `${isCreditGrp ? 'Credit Sales (CrSV)' : 'Cash Sales (CSV)'} Import - Stock Balance Deduction`,
        reference: txnRef,
        notes: notes || `Automated real stock deduction from sales import (${targetStore})`,
        date: grp.dateObj,
        performedBy: req.user._id,
        approvedBy: req.user._id,
        approvedAt: grp.dateObj,
        postedBy: req.user._id,
        postedAt: grp.dateObj,
        totalAmount: grpRevenue,
        totalRevenue: grpRevenue,
        grandTotal: grpRevenue,
        grossProfit: grpGrossProfit,
        stockApplied: true,
        status: 'posted',
        trail: [
          {
            action: 'prepared',
            by: req.user._id,
            byName: req.user.name,
            byRole: req.user.role,
            at: grp.dateObj,
            note: `Prepared via POS Sales Import (${txnRef})`,
          },
          {
            action: 'posted',
            by: req.user._id,
            byName: req.user.name,
            byRole: req.user.role,
            at: grp.dateObj,
            note: `${isCreditGrp ? 'Credit Sales (CrSV)' : 'Cash Sales (CSV)'} import posted & deducted from ${targetStore} real balance`,
          },
        ],
      };
      txnsToInsert.push(txnDoc);

      // Build populated version for immediate ThermalBillModal / bill statement rendering
      populatedVouchersForResponse.push({
        ...txnDoc,
        performedBy: { _id: req.user._id, name: req.user.name, role: req.user.role },
        approvedBy: { _id: req.user._id, name: req.user.name, role: req.user.role },
        postedBy: { _id: req.user._id, name: req.user.name, role: req.user.role },
        items: txnDoc.items.map((it, iIdx) => ({
          ...it,
          material: {
            _id: grpResolvedItems[iIdx].material,
            name: grpResolvedItems[iIdx].materialName,
            code: grpResolvedItems[iIdx].materialCode,
            unit: grpResolvedItems[iIdx].unit,
            unitCost: grpResolvedItems[iIdx].unitCost,
          },
        })),
      });
    }

    salesRecordsToInsert.push({
      _id: salesRecordId,
      voucherNo: assignedVoucherNo,
      storeLocation: targetStore,
      importDate: grp.dateObj,
      saleDate: grp.dateObj,
      reference: shouldSplit
        ? (grp.hasExplicitDocCode ? `${grp.docCode} — ${grp.dateKey}` : `${grp.docCode} (${grp.dateKey})`)
        : (reference || ''),
      notes: notes || `Imported sales — deducted from ${targetStore}`,
      source: grpResolvedItems.length > 0 ? grp.voucherType : 'excel_import',
      lines: grpSaleLines,
      totalRevenue: grpRevenue,
      totalCOGS: grpCOGS,
      grossProfit: grpGrossProfit,
      profitMargin: grpProfitMargin,
      stockTransaction: txnId,
      importedBy: req.user._id,
    });
  }

  // Persist all StockTransactions & SalesRecords in batch, then apply real stock deduction in batch
  if (txnsToInsert.length > 0) {
    await StockTransaction.insertMany(txnsToInsert);
  }
  if (salesRecordsToInsert.length > 0) {
    await SalesRecord.insertMany(salesRecordsToInsert);
  }

  const aggregatedDeductionItems = [];
  for (const [matId, rawQty] of Object.entries(totalMaterialDeductions)) {
    const qty = Math.round(rawQty * 10000) / 10000;
    if (qty <= 0) continue;
    const mat = materialById.get(matId);
    if (!mat) continue;
    aggregatedDeductionItems.push({
      material: mat._id,
      materialName: mat.name,
      materialCode: mat.code || '',
      quantity: Math.max(0.001, qty),
      unit: mat.unit || 'Pcs',
      unitCost: mat.unitCost || 0,
      storeLocation: targetStore,
    });
  }

  if (aggregatedDeductionItems.length > 0) {
    await applyStockMovement(aggregatedDeductionItems, 'out', null, {
      defaultStore: targetStore,
    });
  }

  const totalRevenue = Math.round(allSoldProducts.filter(l => l.matchStatus !== 'unmatched').reduce((s, l) => s + (l.revenue || 0), 0) * 100) / 100;
  const totalCOGS = Math.round(allSoldProducts.filter(l => l.matchStatus !== 'unmatched').reduce((s, l) => s + (l.cogs || 0), 0) * 100) / 100;
  const grossProfit = Math.round((totalRevenue - totalCOGS) * 100) / 100;
  const profitMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;

  invalidateDashboardCache();

  const firstTxn = txnsToInsert[0] || null;
  const firstSalesRec = salesRecordsToInsert[0] || null;

  dispatchWebhookEvent('sales.recorded', {
    source: 'sales_import',
    voucherNo: firstTxn?.voucherNo,
    voucherType: firstTxn?.voucherType,
    splitCount: txnsToInsert.length,
    totalRevenue,
    storeLocation: targetStore,
    deductedItemsCount: aggregatedDeductionItems.length,
  });
  if (aggregatedDeductionItems.length > 0) {
    dispatchWebhookEvent('stock.updated', {
      voucherNo: firstTxn?.voucherNo,
      voucherType: firstTxn?.voucherType,
      storeLocation: targetStore,
      items: aggregatedDeductionItems.map((r) => ({
        materialCode: r.materialCode || '',
        materialName: r.materialName || '',
        quantity: r.quantity,
      })),
    });
  }

  const voucherRangeText = txnsToInsert.length > 1
    ? `${txnsToInsert[0].voucherNo} .. ${txnsToInsert[txnsToInsert.length - 1].voucherNo}`
    : (firstTxn?.voucherNo || '');

  res.status(201).json({
    message: txnsToInsert.length > 0
      ? `Prepared ${txnsToInsert.length} voucher document(s) & bill statement(s) (${voucherRangeText}) and deducted real stock in "${targetStore}".`
      : 'Sales imported. Recorded revenue and P&L (no deductible items matched).',
    salesRecord: firstSalesRec,
    splitCount: txnsToInsert.length,
    vouchers: populatedVouchersForResponse,
    transactionId: firstTxn?._id || null,
    voucherNo: voucherRangeText,
    storeLocation: targetStore,
    deductedItemsCount: aggregatedDeductionItems.length,
    deductedStockDetails: allDeductedDetails,
    summary: {
      totalRevenue,
      totalCOGS,
      grossProfit,
      profitMargin: profitMargin.toFixed(1) + '%',
      totalSoldProducts: allSoldProducts.length,
      matchedCount: allSoldProducts.filter(l => l.matchStatus !== 'unmatched').length,
      unmatchedCount: notFound.length,
      deductedStockItems: aggregatedDeductionItems.length,
      vouchersPrepared: txnsToInsert.length,
    },
    items: allSoldProducts,
    unmatchedProducts: notFound,
  });
});

// ── GET /api/transactions/sales-imports ──────────────────────────────
// Returns recent imported POS sales batches (summary without heavy line arrays)
const getSalesImports = asyncHandler(async (req, res) => {
  const SalesRecord = require('../models/SalesRecord');
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));

  const aggDocs = await SalesRecord.aggregate([
    { $match: { deletedAt: null } },
    { $sort: { createdAt: -1 } },
    { $limit: limit },
    {
      $addFields: {
        itemsCount: { $size: { $ifNull: ['$lines', []] } },
      },
    },
    { $project: { lines: 0 } },
  ]);

  const populated = await SalesRecord.populate(aggDocs, [
    { path: 'importedBy', select: 'name role email' },
    { path: 'stockTransaction', select: 'voucherNo voucherType status storeLocation date deletedAt' },
  ]);

  const activeRecords = populated.filter(
    (r) => !r.stockTransaction || (r.stockTransaction.status !== 'voided' && !r.stockTransaction.deletedAt)
  );

  res.json(activeRecords);
});

// ── GET /api/transactions/sales-imports/:id ──────────────────────────
// Returns full line details + populated StockTransaction for bill statements
const getSalesImportById = asyncHandler(async (req, res) => {
  const SalesRecord = require('../models/SalesRecord');
  const record = await SalesRecord.findOne({ _id: req.params.id, deletedAt: null })
    .populate('importedBy', 'name role email')
    .populate({
      path: 'stockTransaction',
      populate: [
        { path: 'items.material', select: 'name code unit unitCost category' },
        { path: 'performedBy', select: 'name role email' },
        { path: 'approvedBy', select: 'name role' },
        { path: 'postedBy', select: 'name role' },
      ],
    })
    .lean();

  if (!record) {
    res.status(404);
    throw new Error('Imported sales record not found');
  }

  res.json(record);
});

// ── POST /api/transactions/parse-image-sales ─────────────────────────
// Accepts a base64-encoded image of a POS report, runs OCR via ocr.space,
// parses the resulting text for article codes / names / quantities / amounts.
const parseImageSales = asyncHandler(async (req, res) => {
  const { imageBase64, mimeType = 'image/jpeg' } = req.body;
  if (!imageBase64) { res.status(400); throw new Error('No image data provided'); }

  const https = require('https');
  const querystring = require('querystring');

  const OCR_API_KEY = process.env.OCR_API_KEY || 'helloworld'; // helloworld = free demo key

  // Call ocr.space API
  const ocrText = await new Promise((resolve, reject) => {
    const postData = querystring.stringify({
      base64Image: `data:${mimeType};base64,${imageBase64}`,
      language: 'eng',
      isTable: 'true',
      OCREngine: '2',
      apikey: OCR_API_KEY,
    });

    const options = {
      hostname: 'api.ocr.space',
      path: '/parse/image',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const request = https.request(options, (response) => {
      let data = '';
      response.on('data', chunk => { data += chunk; });
      response.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.IsErroredOnProcessing) {
            reject(new Error(json.ErrorMessage?.[0] || 'OCR processing failed'));
            return;
          }
          const text = json.ParsedResults?.[0]?.ParsedText || '';
          resolve(text);
        } catch (e) {
          reject(new Error('Invalid OCR response'));
        }
      });
    });
    request.on('error', reject);
    request.write(postData);
    request.end();
  });

  if (!ocrText.trim()) {
    res.status(422); throw new Error('No text detected in the image. Please use a clearer photo.');
  }

  // ── Parse OCR text for POS data ──────────────────────────────────
  // Lines that look like: CODE  NAME  QTY  AVG_AMOUNT  TOTAL_AMOUNT
  // We try to extract rows with at least a code pattern (P-XXXX) and numbers.
  const rows = [];
  const lines = ocrText.split('\n').map(l => l.trim()).filter(Boolean);

  for (const line of lines) {
    // Skip header/summary lines
    if (/^(category|sub.?category|article|catagory|total|grand|sub\s|add\.|discount|erp|page|count:)/i.test(line)) continue;
    if (/^\s*$/.test(line)) continue;

    // Try to detect a product code pattern (P-XXXX or p-XXXXX-)
    const codeMatch = line.match(/\b([Pp]-?\d{3,6}-?)\b/);
    if (!codeMatch) continue; // skip lines without a product code

    const code = codeMatch[1].replace(/-+$/, '').trim();

    // Extract all numbers from the line
    const nums = [...line.matchAll(/[\d,]+\.?\d*/g)]
      .map(m => parseFloat(m[0].replace(/,/g, '')))
      .filter(n => !isNaN(n) && n > 0);

    if (nums.length < 2) continue; // need at least qty + one amount

    // Heuristic: first small number = qty, last large number = total amount, middle = avg
    const qty = nums[0] <= 1000 ? nums[0] : 1;
    const totalAmt = nums[nums.length - 1];
    const avgAmt = nums.length >= 3 ? nums[nums.length - 2] : (qty > 0 ? totalAmt / qty : totalAmt);

    // Extract product name — text between code and first number
    const afterCode = line.slice(line.indexOf(codeMatch[0]) + codeMatch[0].length);
    const nameMatch = afterCode.match(/^[^0-9\t]*/);
    const name = (nameMatch ? nameMatch[0] : '').replace(/[^\w\s\-\/\(\)]/g, '').trim();

    if (qty <= 0 || totalAmt <= 0) continue;

    rows.push({ code, name, qty, avgAmt, totalAmt });
  }

  res.json({
    rows,
    rawText: ocrText,
    message: rows.length > 0
      ? `Detected ${rows.length} product line(s) from the image.`
      : 'No product lines detected. The image may be unclear or not in CNET format.',
  });
});

// ── PUT /api/transactions/:id/payment ─────────────────────────────────
// Record payment against credit sale
const recordSalePayment = asyncHandler(async (req, res) => {
  const { amount, notes } = req.body;
  const paymentAmount = Number(amount);
  if (!paymentAmount || paymentAmount <= 0) {
    res.status(400);
    throw new Error('Valid payment amount is required');
  }

  const txn = await StockTransaction.findById(req.params.id);
  if (!txn) {
    res.status(404);
    throw new Error('Transaction not found');
  }

  const newAmountPaid = (txn.amountPaid || 0) + paymentAmount;
  txn.amountPaid = newAmountPaid;
  const total = txn.totalRevenue || txn.totalAmount;

  if (newAmountPaid >= total) {
    txn.paymentStatus = 'paid';
  } else if (newAmountPaid > 0) {
    txn.paymentStatus = 'partial';
  }

  txn.trail = txn.trail || [];
  txn.trail.push({
    action: 'payment',
    by: req.user._id,
    byName: req.user.name,
    byRole: req.user.role,
    note: `Received payment of ETB ${paymentAmount.toFixed(2)}${notes ? ' (' + notes + ')' : ''}. Total paid: ETB ${newAmountPaid.toFixed(2)} / ${total.toFixed(2)}`,
  });

  await txn.save();

  const populated = await StockTransaction.findById(txn._id)
    .populate('material', 'name unit unitCost category currentStock')
    .populate('items.material', 'name unit unitCost category currentStock')
    .populate('supplier', 'name')
    .populate('performedBy checkedBy approvedBy postedBy', 'name role email');

  res.json(populated);
});

// ── PUT /api/transactions/:id/attachments ─────────────────────────────
// Attachment-only update for vouchers (safe for posted vouchers without altering financial/stock data)
const updateTransactionAttachments = asyncHandler(async (req, res) => {
  const txn = await StockTransaction.findById(req.params.id);
  if (!txn || txn.deletedAt) {
    res.status(404);
    throw new Error('Transaction not found');
  }

  const incoming = Array.isArray(req.body.attachments) ? req.body.attachments : [];
  const formattedAttachments = incoming
    .filter((a) => a && (a.url || typeof a === 'string'))
    .map((a) => ({
      url: typeof a === 'string' ? a : a.url,
      name: (typeof a === 'object' && a.name) ? a.name : 'Receipt',
      mimeType: (typeof a === 'object' && a.mimeType) ? a.mimeType : 'image/jpeg',
      size: (typeof a === 'object' && Number(a.size)) ? Number(a.size) : 0,
      uploadedAt: (typeof a === 'object' && a.uploadedAt) ? new Date(a.uploadedAt) : new Date(),
    }));

  txn.attachments = formattedAttachments;
  txn.attachment = formattedAttachments[0]?.url || '';

  txn.trail = txn.trail || [];
  txn.trail.push({
    action: 'attachments_updated',
    by: req.user._id,
    byName: req.user.name,
    byRole: req.user.role,
    note: `Updated voucher attachments (${formattedAttachments.length} file${formattedAttachments.length === 1 ? '' : 's'}).`,
  });

  await txn.save();

  const populated = await StockTransaction.findById(txn._id)
    .populate('material', 'name unit unitCost category currentStock')
    .populate('items.material', 'name unit unitCost category currentStock')
    .populate('supplier', 'name')
    .populate('performedBy checkedBy approvedBy postedBy', 'name role email');

  res.json(populated);
});

// ── GET /api/transactions/reconciliation ─────────────────────────────
const getReconciliationSummary = asyncHandler(async (req, res) => {
  const { storeLocation, materialId } = req.query;
  const filter = { isActive: true };
  if (storeLocation && storeLocation !== 'all') {
    const sRegex = new RegExp(`^${storeLocation.trim()}$`, 'i');
    filter.$or = [
      { storeLocation: sRegex },
      { 'storeBalances.store': sRegex },
    ];
  }
  if (materialId) {
    filter._id = materialId;
  }

  const materials = await RawMaterial.find(filter).lean();
  let latestCount = null;
  try {
    const InventoryCount = require('../models/InventoryCount');
    const countFilter = { status: { $ne: 'closed' } };
    if (storeLocation && storeLocation !== 'all') {
      countFilter.storeLocation = storeLocation;
    }
    latestCount = await InventoryCount.findOne(countFilter)
      .sort({ createdAt: -1 })
      .lean();
  } catch { /* ignore */ }

  const results = [];
  for (const mat of materials) {
    const curStock = (storeLocation && storeLocation !== 'all')
      ? getStoreStock(mat, storeLocation)
      : (mat.currentStock ?? 0);
    let physCount = null;

    if (latestCount?.lines?.length) {
      const line = latestCount.lines.find(l => l.material?.toString() === mat._id.toString());
      if (line && line.physicalCount !== null && line.physicalCount !== undefined) {
        physCount = Number(line.physicalCount);
      }
    }

    let recommendation = 'balanced';
    let suggestedVoucherType = null;
    let suggestedQty = 0;
    let projectedBalance = curStock;
    let reason = '';

    if (curStock < 0 && (physCount === null || physCount === 0)) {
      recommendation = 'negative_stock';
      suggestedVoucherType = 'pos_adjustment';
      suggestedQty = Math.abs(curStock);
      projectedBalance = 0;
      reason = 'System stock is negative. Suggesting PSAV to restore ledger to zero.';
    } else if (physCount !== null) {
      const diff = physCount - curStock;
      if (diff > 0) {
        recommendation = 'surplus';
        suggestedVoucherType = 'pos_adjustment';
        suggestedQty = Number(diff.toFixed(4));
        projectedBalance = physCount;
        reason = `Physical stock (${physCount}) exceeds system stock (${curStock}). Positive adjustment recommended.`;
      } else if (diff < 0) {
        recommendation = 'shortage';
        suggestedVoucherType = 'neg_adjustment';
        suggestedQty = Number(Math.abs(diff).toFixed(4));
        projectedBalance = physCount;
        reason = `System stock (${curStock}) exceeds physical count (${physCount}). Negative adjustment recommended.`;
      } else {
        recommendation = 'matched';
        reason = 'Physical count matches system ledger balance.';
      }
    } else {
      reason = 'No physical variance recorded.';
    }

    results.push({
      materialId: mat._id,
      code: mat.code || '',
      name: mat.name,
      category: mat.category || 'Item',
      unit: mat.unit || 'Pcs',
      unitCost: mat.unitCost || 0,
      storeLocation: (storeLocation && storeLocation !== 'all') ? storeLocation : (mat.storeLocation || 'Main store'),
      systemStock: curStock,
      physicalCount: physCount,
      variance: physCount !== null ? (physCount - curStock) : 0,
      recommendation,
      suggestedVoucherType,
      suggestedQty,
      projectedBalance,
      reason,
    });
  }

  res.json(results);
});

module.exports = {
  getTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  bulkDeleteTransactions,
  restoreTransaction,
  permanentDeleteTransaction,
  getVoucherSummary,
  getNextVoucherNo,
  getReconciliationSummary,
  advanceTransaction,
  checkSalesStock,
  importSales,
  getSalesImports,
  getSalesImportById,
  parseImageSales,
  recordSalePayment,
  updateTransactionAttachments,
};
