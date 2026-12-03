const asyncHandler = require('express-async-handler');
const StockTransaction = require('../models/StockTransaction');
const Purchase = require('../models/Purchase');
const RawMaterial = require('../models/RawMaterial');
const Supplier = require('../models/Supplier');
const User = require('../models/User');
const {
  buildDayRange,
  buildRangeFilter,
  getClientTimezoneOffset,
  parseDateBoundary,
  formatLocalDate,
} = require('../utils/dateRangeHelper');

// ── helpers ──────────────────────────────────────────────────────────
const dayRange = (dateParam, req) => buildDayRange(dateParam, req);

const rangeFilter = (from, to, req) => buildRangeFilter(from, to, req);

const populateTxn = (q) =>
  q.populate('items.material', 'name unit unitCost')
    .populate('material', 'name unit')
    .populate('supplier', 'name')
    .populate('performedBy', 'name role')
    .populate('checkedBy', 'name role')
    .populate('approvedBy', 'name role')
    .populate('postedBy', 'name role')
    .sort({ date: -1, createdAt: -1 });

const canonicalVt = (t) => {
  const vt = t?.voucherType || (t?.type === 'in' ? 'pos_adjustment' : 'neg_adjustment');
  if (vt === 'psav') return 'pos_adjustment';
  if (vt === 'nsav') return 'neg_adjustment';
  return vt;
};

const OUT_VOUCHER_TYPES = ['disposal', 'neg_adjustment', 'sales_import', 'cash_sale', 'credit_sale', 'cash_sales', 'credit_sales'];
const isOutTxn = (txn, vt) => OUT_VOUCHER_TYPES.includes(vt) || txn?.type === 'out';

// ── GET /api/reports/daily ────────────────────────────────────────────
const getDailyReport = asyncHandler(async (req, res) => {
  const { start, end, dateStr } = dayRange(req.query.date, req);

  const transactions = await populateTxn(
    StockTransaction.find({ date: { $gte: start, $lte: end }, deletedAt: null, status: { $ne: 'voided' } })
  );

  const purchases = await Purchase.find({ purchaseDate: { $gte: start, $lte: end }, deletedAt: null, status: { $ne: 'cancelled' } })
    .populate('supplier', 'name')
    .populate('items.material', 'name unit');

  const stockIn = transactions.filter(t => t.type === 'in').reduce((s, t) => s + (t.quantity || 0), 0);
  const stockOut = transactions.filter(t => t.type === 'out').reduce((s, t) => s + (t.quantity || 0), 0);
  const purchaseTotal = purchases.reduce((s, p) => s + p.totalAmount, 0);

  // Breakdown by voucher type for the day
  const byVoucher = {};
  for (const t of transactions) {
    const vt = canonicalVt(t);
    if (!byVoucher[vt]) byVoucher[vt] = { count: 0, totalAmount: 0, transactions: [] };
    byVoucher[vt].count++;
    byVoucher[vt].totalAmount += t.totalAmount || 0;
    byVoucher[vt].transactions.push(t);
  }

  res.json({ date: dateStr, stockIn, stockOut, purchaseTotal, transactions, purchases, byVoucher });
});

// ── GET /api/reports/voucher ──────────────────────────────────────────
// Generic per-voucher-type report with date range
// Query: voucherType, from, to
const getVoucherReport = asyncHandler(async (req, res) => {
  const { voucherType, from, to } = req.query;

  const filter = { deletedAt: null, status: { $nin: ['voided', 'deleted'] }, isVoided: { $ne: true } };
  if (voucherType) filter.voucherType = voucherType;
  const df = rangeFilter(from, to, req);
  if (df) filter.date = df;

  const transactions = await populateTxn(StockTransaction.find(filter));

  const totalAmount = transactions.reduce((s, t) => s + (t.totalAmount || 0), 0);
  const totalQty = transactions.reduce((s, t) => s + (t.quantity || 0), 0);

  // Item-level breakdown: which materials were moved
  const materialMap = {};
  for (const txn of transactions) {
    const lineItems = txn.items?.length ? txn.items : [{ material: txn.material, quantity: txn.quantity, unitCost: txn.unitCost, totalCost: (txn.unitCost || 0) * (txn.quantity || 0) }];
    for (const li of lineItems) {
      if (!li.material) continue;
      const id = li.material._id?.toString() ?? li.material.toString();
      if (!materialMap[id]) materialMap[id] = { name: li.material.name ?? '—', unit: li.material.unit ?? '', totalQty: 0, totalCost: 0 };
      materialMap[id].totalQty += li.quantity || 0;
      materialMap[id].totalCost += li.totalCost || 0;
    }
  }

  res.json({
    voucherType: voucherType || 'all',
    from: from || null,
    to: to || null,
    count: transactions.length,
    totalAmount,
    totalQty,
    materialBreakdown: Object.values(materialMap).sort((a, b) => b.totalCost - a.totalCost),
    transactions,
  });
});

// ── GET /api/reports/cash-grv ─────────────────────────────────────────
const getCashGRVReport = asyncHandler(async (req, res) => {
  req.query.voucherType = 'cash_grv';
  return getVoucherReport(req, res);
});

// ── GET /api/reports/credit-grv ───────────────────────────────────────
const getCreditGRVReport = asyncHandler(async (req, res) => {
  req.query.voucherType = 'credit_grv';
  return getVoucherReport(req, res);
});

// ── GET /api/reports/disposal ─────────────────────────────────────────
const getDisposalReport = asyncHandler(async (req, res) => {
  req.query.voucherType = 'disposal';
  return getVoucherReport(req, res);
});

// ── GET /api/reports/neg-adjustment ──────────────────────────────────
const getNegAdjReport = asyncHandler(async (req, res) => {
  req.query.voucherType = 'neg_adjustment';
  return getVoucherReport(req, res);
});

// ── GET /api/reports/pos-adjustment ──────────────────────────────────
const getPosAdjReport = asyncHandler(async (req, res) => {
  req.query.voucherType = 'pos_adjustment';
  return getVoucherReport(req, res);
});

// ── GET /api/reports/fresh-bazaar ────────────────────────────────────
const getFreshBazaarReport = asyncHandler(async (req, res) => {
  req.query.voucherType = 'fresh_bazaar';
  return getVoucherReport(req, res);
});

// ── GET /api/reports/stock-levels ────────────────────────────────────
const getStockLevelReport = asyncHandler(async (req, res) => {
  const materials = await RawMaterial.find({ deletedAt: null, isActive: true }).sort({ name: 1 });
  const totalValue = materials.reduce((s, m) => s + m.currentStock * (m.unitCost || 0), 0);
  res.json({ materials, totalValue, count: materials.length });
});

// ── GET /api/reports/purchases ────────────────────────────────────────
const getPurchaseReport = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const filter = { deletedAt: null, status: { $ne: 'cancelled' } };
  const df = rangeFilter(from, to, req);
  if (df) filter.purchaseDate = df;

  const purchases = await Purchase.find(filter)
    .populate('supplier', 'name')
    .populate('items.material', 'name unit')
    .sort({ purchaseDate: -1 });

  const totalAmount = purchases.reduce((s, p) => s + p.totalAmount, 0);
  res.json({ purchases, totalAmount, count: purchases.length });
});

// ── GET /api/reports/summary ──────────────────────────────────────────
// Cross-voucher summary for dashboard / overview
const getSummaryReport = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const match = { deletedAt: null, status: { $nin: ['voided', 'deleted'] }, isVoided: { $ne: true } };
  const df = rangeFilter(from, to, req);
  if (df) match.date = df;

  const agg = await StockTransaction.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$voucherType',
        count: { $sum: 1 },
        totalAmount: { $sum: '$totalAmount' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const labels = {
    cash_grv: 'Cash GRV',
    credit_grv: 'Credit GRV',
    disposal: 'Goods Disposal',
    neg_adjustment: 'Negative Adjustment',
    pos_adjustment: 'Positive Adjustment',
    fresh_bazaar: 'Fresh Bazaar GRV',
  };

  const result = agg.map(r => ({ ...r, label: labels[r._id] ?? r._id }));
  res.json({ from: from || null, to: to || null, summary: result });
});

// ── GET /api/reports/stock-balance ────────────────────────────────────
// Comprehensive Stock Balance & Movements Reconciliation
const getStockBalanceReport = asyncHandler(async (req, res) => {
  let {
    from,
    to,
    fromTime,
    toTime,
    enquiryTime,
    asOfTime,
    time,
    month,
    category,
    search,
    status,
    store,
    gsl,
    itemType,
    article,
    activeArticles = 'A',
    enquiryDate,
    dateCriteria = 'at_the_day_of',
    removeZeroBalance,
    transactedArticles,
  } = req.query;

  const effectiveFromTime = fromTime || req.query.startTime || req.query.timeFrom || null;
  const effectiveToTime = toTime || enquiryTime || asOfTime || time || req.query.endTime || req.query.timeTo || null;

  const now = new Date();
  const tzOffset = getClientTimezoneOffset(req);

  let selectedMonthLabel = null;
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1, 0, 0, 0, 0);
    const lastDay = new Date(y, m, 0, 23, 59, 59, 999);
    from = `${y}-${String(m).padStart(2, '0')}-01`;
    to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;
    selectedMonthLabel = firstDay.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  } else if (dateCriteria === 'at_the_day_of') {
    const targetDate = enquiryDate || to || from || formatLocalDate(now, tzOffset);
    from = targetDate;
    to = targetDate;
  } else if (dateCriteria === 'as_of_date') {
    if (enquiryDate) {
      to = enquiryDate;
      from = null;
    }
  } else if (dateCriteria === 'all') {
    from = null;
    to = null;
  } else if (enquiryDate && !from && !to) {
    from = enquiryDate;
    to = enquiryDate;
  }

  const matFilter = { deletedAt: null };
  // Active Articles filter: 'A' (active), 'I' (inactive), 'All' (both)
  if (activeArticles === 'I' || activeArticles === 'inactive') {
    matFilter.isActive = false;
  } else if (activeArticles === 'All' || activeArticles === 'all') {
    // include all articles
  } else {
    matFilter.isActive = true;
  }

  // GSL / Item Type filter
  const resolvedType = gsl || itemType;
  if (resolvedType && resolvedType !== 'all' && resolvedType !== 'Item') {
    matFilter.itemType = resolvedType;
  }

  // Category filter
  if (category && category !== 'all') {
    matFilter.category = category;
  }

  // Store filter
  if (store && store !== 'all' && store.toLowerCase() !== 'all stores') {
    matFilter.storeLocation = { $regex: new RegExp(`^${store.trim()}$`, 'i') };
  }

  // Specific Article filter
  if (article && article !== 'all') {
    const mongoose = require('mongoose');
    if (mongoose.Types.ObjectId.isValid(article)) {
      matFilter._id = article;
    } else {
      matFilter.$or = [
        { code: { $regex: article, $options: 'i' } },
        { name: { $regex: article, $options: 'i' } },
      ];
    }
  }

  // Search filter
  if (search && search.trim()) {
    const searchRegex = { $regex: search.trim(), $options: 'i' };
    if (matFilter.$or) {
      matFilter.$and = [
        { $or: matFilter.$or },
        { $or: [{ name: searchRegex }, { code: searchRegex }, { category: searchRegex }] },
      ];
      delete matFilter.$or;
    } else {
      matFilter.$or = [
        { name: searchRegex },
        { code: searchRegex },
        { category: searchRegex },
      ];
    }
  }

  const materials = await RawMaterial.find(matFilter).sort({ name: 1 }).lean();
  const materialIds = materials.map(m => m._id.toString());
  const materialMap = {};

  materials.forEach(m => {
    materialMap[m._id.toString()] = {
      _id: m._id,
      code: m.code || '',
      name: m.name,
      category: m.category || 'General',
      itemType: m.itemType || 'Raw Material',
      unit: m.unit,
      unitCost: Number(m.unitCost || 0),
      reorderLevel: Number(m.reorderLevel || 0),
      minStock: Number(m.minStock || 0),
      storeLocation: m.storeLocation || 'Main Store',
      storeBalances: m.storeBalances || [],
      isActive: m.isActive !== false,
      currentStock: Number(m.currentStock || 0),
      // movements in period
      cash_grv: { qty: 0, cost: 0 },
      credit_grv: { qty: 0, cost: 0 },
      fresh_bazaar: { qty: 0, cost: 0 },
      pos_adjustment: { qty: 0, cost: 0 },
      neg_adjustment: { qty: 0, cost: 0 },
      disposal: { qty: 0, cost: 0 },
      sales_import: { qty: 0, cost: 0 },
      other_in: { qty: 0, cost: 0 },
      other_out: { qty: 0, cost: 0 },
      postPeriodNetChange: 0,
    };
  });

  let startDate = from ? parseDateBoundary(from, 'start', tzOffset, effectiveFromTime) : null;
  let endDate = to ? parseDateBoundary(to, 'end', tzOffset, effectiveToTime) : null;

  const txnQuery = {
    $or: [{ status: { $in: ['approved', 'posted'] } }, { stockApplied: true }],
    status: { $nin: ['voided', 'deleted'] },
    isVoided: { $ne: true },
    deletedAt: null,
  };
  if (startDate) {
    txnQuery.date = { $gte: startDate };
  }

  const transactions = await StockTransaction.find(txnQuery).lean();

  for (const txn of transactions) {
    const txnDate = new Date(txn.date);
    const vt = canonicalVt(txn);
    const isOut = isOutTxn(txn, vt);

    const items = txn.items && txn.items.length > 0
      ? txn.items
      : [{
        material: txn.material,
        quantity: txn.quantity,
        unitCost: txn.unitCost || 0,
        totalCost: txn.totalAmount || ((txn.unitCost || 0) * (txn.quantity || 0)),
      }];

    for (const item of items) {
      if (!item.material) continue;
      const mId = item.material.toString();
      const target = materialMap[mId];
      if (!target) continue;

      const qty = Number(item.quantity || 0);
      const cost = Number(item.totalCost || (item.unitCost ? item.unitCost * qty : target.unitCost * qty) || 0);

      if (endDate && txnDate > endDate) {
        // Adjust for transactions occurring after selected end date
        if (isOut) {
          target.postPeriodNetChange += qty;
        } else {
          target.postPeriodNetChange -= qty;
        }
      } else if (!startDate || txnDate >= startDate) {
        if (target[vt]) {
          target[vt].qty += qty;
          target[vt].cost += cost;
        } else if (isOut) {
          target.other_out.qty += qty;
          target.other_out.cost += cost;
        } else {
          target.other_in.qty += qty;
          target.other_in.cost += cost;
        }
      }
    }
  }

  let totalOpeningVal = 0;
  let totalInVal = 0;
  let totalOutVal = 0;
  let totalClosingVal = 0;

  const rows = [];

  for (const mId of materialIds) {
    const item = materialMap[mId];

    const closingStock = (endDate && endDate < now)
      ? Number((item.currentStock + item.postPeriodNetChange).toFixed(4))
      : Number(item.currentStock.toFixed(4));

    const totalInQty = Number((
      item.cash_grv.qty +
      item.credit_grv.qty +
      item.fresh_bazaar.qty +
      item.pos_adjustment.qty +
      item.other_in.qty
    ).toFixed(4));

    const totalInCost = Number((
      item.cash_grv.cost +
      item.credit_grv.cost +
      item.fresh_bazaar.cost +
      item.pos_adjustment.cost +
      item.other_in.cost
    ).toFixed(2));

    const totalOutQty = Number((
      item.neg_adjustment.qty +
      item.disposal.qty +
      item.sales_import.qty +
      item.other_out.qty
    ).toFixed(4));

    const totalOutCost = Number((
      item.neg_adjustment.cost +
      item.disposal.cost +
      item.sales_import.cost +
      item.other_out.cost
    ).toFixed(2));

    // Opening Stock = Closing Stock - Total In + Total Out
    const openingStock = Number((closingStock - totalInQty + totalOutQty).toFixed(4));
    const openingValue = Number((Math.max(0, openingStock) * item.unitCost).toFixed(2));
    const closingValue = Number((Math.max(0, closingStock) * item.unitCost).toFixed(2));

    let rowStatus = 'in_stock';
    if (closingStock <= 0) rowStatus = 'out_of_stock';
    else if (closingStock <= item.reorderLevel) rowStatus = 'low_stock';

    if (status && status !== 'all' && rowStatus !== status) {
      continue;
    }

    // Remove zero balance items if filter is active
    if ((removeZeroBalance === 'true' || removeZeroBalance === true || removeZeroBalance === '1') && closingStock <= 0) {
      continue;
    }

    // Filter transacted articles only if requested
    if ((transactedArticles === 'true' || transactedArticles === true || transactedArticles === '1') && totalInQty === 0 && totalOutQty === 0) {
      continue;
    }

    totalOpeningVal += openingValue;
    totalInVal += totalInCost;
    totalOutVal += totalOutCost;
    totalClosingVal += closingValue;

    rows.push({
      _id: item._id,
      code: item.code || (item._id ? 'ART-' + item._id.toString().slice(-5).toUpperCase() : '—'),
      name: item.name,
      category: item.category,
      itemType: item.itemType || 'Raw Material',
      unit: item.unit,
      unitCost: item.unitCost,
      reorderLevel: item.reorderLevel,
      minStock: item.minStock || 0,
      storeLocation: item.storeLocation || 'Main Store',
      storeBalances: item.storeBalances || [],
      mainStoreStock: closingStock,
      isActive: item.isActive !== false,
      openingStock,
      openingValue,
      cashGrvQty: Number(item.cash_grv.qty.toFixed(4)),
      cashGrvCost: Number(item.cash_grv.cost.toFixed(2)),
      creditGrvQty: Number(item.credit_grv.qty.toFixed(4)),
      creditGrvCost: Number(item.credit_grv.cost.toFixed(2)),
      freshBazaarQty: Number(item.fresh_bazaar.qty.toFixed(4)),
      freshBazaarCost: Number(item.fresh_bazaar.cost.toFixed(2)),
      posAdjQty: Number(item.pos_adjustment.qty.toFixed(4)),
      posAdjCost: Number(item.pos_adjustment.cost.toFixed(2)),
      totalInQty,
      totalInCost,
      negAdjQty: Number(item.neg_adjustment.qty.toFixed(4)),
      negAdjCost: Number(item.neg_adjustment.cost.toFixed(2)),
      disposalQty: Number(item.disposal.qty.toFixed(4)),
      disposalCost: Number(item.disposal.cost.toFixed(2)),
      salesImportQty: Number(item.sales_import.qty.toFixed(4)),
      salesImportCost: Number(item.sales_import.cost.toFixed(2)),
      totalOutQty,
      totalOutCost,
      netMovementQty: Number((totalInQty - totalOutQty).toFixed(4)),
      closingStock,
      closingValue,
      status: rowStatus,
    });
  }

  const [categories, stores, itemTypes, allArticles] = await Promise.all([
    RawMaterial.distinct('category', { deletedAt: null }),
    RawMaterial.distinct('storeLocation', { deletedAt: null }),
    RawMaterial.distinct('itemType', { deletedAt: null }),
    RawMaterial.find({ deletedAt: null }).select('code name category unit storeLocation itemType isActive').sort({ name: 1 }).lean(),
  ]);

  const uniqueStores = ['Main store', ...stores.filter(s => s && s.toLowerCase() !== 'main store')];

  res.json({
    from: from || null,
    to: to || null,
    fromTime: effectiveFromTime || null,
    toTime: effectiveToTime || null,
    month: month || null,
    monthLabel: selectedMonthLabel || null,
    enquiryDate: enquiryDate || to || null,
    enquiryTime: effectiveToTime || null,
    dateCriteria: dateCriteria || 'at_the_day_of',
    count: rows.length,
    totals: {
      openingValue: Number(totalOpeningVal.toFixed(2)),
      inwardValue: Number(totalInVal.toFixed(2)),
      outwardValue: Number(totalOutVal.toFixed(2)),
      closingValue: Number(totalClosingVal.toFixed(2)),
      totalQty: Number(rows.reduce((sum, r) => sum + (r.closingStock || 0), 0).toFixed(2)),
    },
    categories: ['all', ...categories.filter(Boolean)],
    stores: ['all', ...Array.from(new Set(uniqueStores))],
    gslList: ['Item', 'Raw Material', 'Finished Product', 'Trading Item'],
    articles: allArticles.map(a => ({
      _id: a._id,
      code: a.code || 'ART-' + a._id.toString().slice(-5).toUpperCase(),
      name: a.name,
      category: a.category || 'General',
      itemType: a.itemType || 'Raw Material',
      unit: a.unit || 'Piece (Pcs)',
      storeLocation: a.storeLocation || 'Main Store',
      isActive: a.isActive !== false,
    })),
    items: rows,
  });
});

const VOUCHER_NAME_MAP = {
  cash_grv: 'Cash Goods Receiving Voucher',
  credit_grv: 'Credit Goods Receiving Voucher',
  disposal: 'Goods Disposal',
  neg_adjustment: 'Negative Stock Adjustment Voucher',
  pos_adjustment: 'Positive Stock Adjustment Voucher',
  psav: 'Positive Stock Adjustment Voucher',
  nsav: 'Negative Stock Adjustment Voucher',
  fresh_bazaar: 'Fresh Bazaar GRV',
  sales_import: 'Sales Import',
  cash_sale: 'Cash Sale',
  credit_sale: 'Credit Sale',
};

// ── GET /api/reports/stock-balance/ledger/:materialId ─────────────────
const getItemStockLedger = asyncHandler(async (req, res) => {
  const { materialId } = req.params;
  let { from, to, month, dateCriteria, enquiryDate, fromTime, toTime, enquiryTime, asOfTime, time } = req.query;

  const tzOffset = getClientTimezoneOffset(req);
  const now = new Date();
  const effectiveFromTime = fromTime || req.query.startTime || null;
  const effectiveToTime = toTime || enquiryTime || asOfTime || time || null;

  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    const lastDay = new Date(y, m, 0, 23, 59, 59, 999);
    from = `${y}-${String(m).padStart(2, '0')}-01`;
    to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;
  } else if (dateCriteria === 'all') {
    from = null;
    to = null;
  } else if (dateCriteria === 'at_the_day_of' || dateCriteria === 'as_of_date' || (enquiryDate && !from && !to)) {
    const target = enquiryDate || to || from || formatLocalDate(now, tzOffset);
    from = null;
    to = target;
  }

  const material = await RawMaterial.findById(materialId).lean();
  if (!material) {
    res.status(404);
    throw new Error('Material not found');
  }

  const filter = {
    status: { $nin: ['voided', 'deleted'] },
    isVoided: { $ne: true },
    deletedAt: null,
    $and: [
      { $or: [{ status: { $in: ['approved', 'posted'] } }, { stockApplied: true }] },
      { $or: [{ material: materialId }, { 'items.material': materialId }] },
    ],
  };

  // Fetch all applied movements for this item so post-period deltas & unlogged initial stock reconcile cleanly with Stock Balance End Balance
  const transactions = await StockTransaction.find(filter)
    .populate('supplier', 'name')
    .populate('performedBy', 'name role')
    .populate('checkedBy', 'name role')
    .populate('approvedBy', 'name role')
    .populate('postedBy', 'name role')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  const startBoundary = from ? parseDateBoundary(from, 'start', tzOffset, effectiveFromTime) : null;
  const endBoundary = to ? parseDateBoundary(to, 'end', tzOffset, effectiveToTime) : null;

  let postPeriodNetChange = 0;
  let txnsUpToEndNet = 0;
  const upToEndRows = [];

  for (const txn of transactions) {
    const vt = canonicalVt(txn);
    const isOut = isOutTxn(txn, vt);
    const txnDateObj = new Date(txn.date || txn.createdAt);

    const items = txn.items?.length
      ? txn.items.filter(i => i.material?.toString() === materialId.toString())
      : (txn.material?.toString() === materialId.toString() ? [txn] : []);

    for (const item of items) {
      const qty = Number(item.quantity || 0);
      if (qty === 0) continue;

      const inQty = isOut ? 0 : qty;
      const outQty = isOut ? qty : 0;

      if (endBoundary && txnDateObj > endBoundary) {
        postPeriodNetChange += isOut ? qty : -qty;
        continue;
      }

      txnsUpToEndNet += (inQty - outQty);
      upToEndRows.push({ txn, item, vt, qty, inQty, outQty, txnDateObj });
    }
  }

  const currentStock = Number(material.currentStock || 0);
  const targetEndBalance = (endBoundary && endBoundary < now)
    ? Number((currentStock + postPeriodNetChange).toFixed(4))
    : Number(currentStock.toFixed(4));

  // Any initial/unlogged seed balance so running balance always terminates at targetEndBalance (End Balance)
  const unloggedInitialStock = Number((targetEndBalance - txnsUpToEndNet).toFixed(4));

  let runningStock = unloggedInitialStock;
  let openingStock = unloggedInitialStock;
  let openingRowInserted = false;
  const ledgerEntries = [];

  const pushOpeningRow = (bal, refDate) => {
    openingRowInserted = true;
    const rounded = Number(bal.toFixed(4));
    ledgerEntries.push({
      txnId: null,
      isOpeningRow: true,
      date: refDate,
      createdAt: refDate,
      voucherType: 'opening_balance',
      voucherName: 'Opening Balance',
      voucherNo: 'OPENING-BAL',
      consignee: material.storeLocation || 'Main Store',
      supplier: '—',
      reason: 'Opening / Initial Stock Balance',
      inQty: rounded > 0 ? rounded : 0,
      outQty: rounded < 0 ? Math.abs(rounded) : 0,
      unitCost: Number(material.unitCost || 0),
      totalCost: Number((Math.abs(rounded) * Number(material.unitCost || 0)).toFixed(2)),
      balanceAfter: rounded,
      status: 'posted',
      checkedBy: '',
      approvedBy: '',
      postedBy: '',
      performedBy: 'System',
    });
  };

  if (!startBoundary && Math.abs(unloggedInitialStock) > 0.0001) {
    pushOpeningRow(unloggedInitialStock, material.createdAt || upToEndRows[0]?.txnDateObj || now);
  }

  for (const { txn, item, vt, qty, inQty, outQty, txnDateObj } of upToEndRows) {
    runningStock += (inQty - outQty);

    if (startBoundary && txnDateObj < startBoundary) {
      openingStock = Number(runningStock.toFixed(4));
      continue;
    }

    if (startBoundary && !openingRowInserted && Math.abs(openingStock) > 0.0001) {
      pushOpeningRow(openingStock, startBoundary);
    } else if (startBoundary && !openingRowInserted) {
      openingRowInserted = true;
    }

    const unitCost = Number(item.unitCost ?? material.unitCost ?? 0);
    const totalCost = Number(item.totalCost ?? (unitCost * qty) ?? 0);
    const consignee =
      txn.supplier?.name ||
      txn.customerName ||
      txn.employeeName ||
      (txn.consigneeUnit && txn.consigneeUnit.toLowerCase() !== 'main store' ? txn.consigneeUnit : '') ||
      '';

    ledgerEntries.push({
      txnId: txn._id,
      date: txn.date || txn.createdAt,
      createdAt: txn.createdAt,
      voucherType: vt,
      voucherName: VOUCHER_NAME_MAP[vt] || vt,
      voucherNo: txn.voucherNo || '—',
      consignee,
      supplier: txn.supplier?.name || '—',
      reason: txn.reason || txn.reference || txn.notes || '—',
      inQty,
      outQty,
      unitCost,
      totalCost,
      balanceAfter: Number(runningStock.toFixed(4)),
      status: txn.status || 'pending',
      checkedBy: txn.checkedBy?.name || '',
      approvedBy: txn.approvedBy?.name || '',
      postedBy: txn.postedBy?.name || '',
      performedBy: txn.performedBy?.name || '—',
    });
  }

  // If date range has no transactions inside the window, still show carried opening balance when non-zero
  if (startBoundary && !openingRowInserted && Math.abs(openingStock) > 0.0001) {
    pushOpeningRow(openingStock, startBoundary);
  }

  res.json({
    material,
    openingStock: Number(openingStock.toFixed(4)),
    closingStock: targetEndBalance,
    count: ledgerEntries.length,
    ledger: ledgerEntries,
  });
});

// ── GET /api/reports/stock-balance/transactions ────────────────────────
// Returns all transactions that move stock during the stock balance period,
// strictly sorted in time sequence with h:m:s, voucher details, and workflow status.
const getStockBalanceTransactions = asyncHandler(async (req, res) => {
  let { from, to, fromTime, toTime, enquiryTime, asOfTime, time, month, voucherType, status, sort = 'desc', search, dateCriteria, enquiryDate } = req.query;

  const tzOffset = getClientTimezoneOffset(req);
  const now = new Date();
  const effectiveFromTime = fromTime || req.query.startTime || null;
  const effectiveToTime = toTime || enquiryTime || asOfTime || time || null;

  let selectedMonthLabel = null;
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1, 0, 0, 0, 0);
    const lastDay = new Date(y, m, 0, 23, 59, 59, 999);
    from = `${y}-${String(m).padStart(2, '0')}-01`;
    to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;
    selectedMonthLabel = firstDay.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  } else if (dateCriteria === 'at_the_day_of' || (enquiryDate && !from && !to)) {
    const target = enquiryDate || to || from || formatLocalDate(now, tzOffset);
    from = target;
    to = target;
  }

  const filter = { deletedAt: null, isVoided: { $ne: true } };
  if (status && status !== 'all' && status !== 'voided') {
    filter.status = status;
  } else {
    filter.status = { $nin: ['voided', 'deleted'] };
  }

  const df = rangeFilter(from, to, req, effectiveFromTime, effectiveToTime);
  if (df) filter.date = df;

  if (voucherType && voucherType !== 'all') {
    if (voucherType === 'grv') {
      filter.voucherType = { $in: ['cash_grv', 'credit_grv', 'fresh_bazaar'] };
    } else if (voucherType === 'adjustment') {
      filter.voucherType = { $in: ['pos_adjustment', 'neg_adjustment', 'psav', 'nsav'] };
    } else {
      filter.voucherType = voucherType;
    }
  }

  const sortOrder = sort === 'asc' ? 1 : -1;

  const transactions = await StockTransaction.find(filter)
    .populate('material', 'name code unit unitCost category')
    .populate('items.material', 'name code unit unitCost category')
    .populate('supplier', 'name tin contactPerson phone')
    .populate('performedBy', 'name role')
    .populate('checkedBy', 'name role')
    .populate('approvedBy', 'name role')
    .populate('postedBy', 'name role')
    .sort({ date: sortOrder, createdAt: sortOrder })
    .lean();

  let filtered = transactions;
  if (search && search.trim()) {
    const s = search.trim().toLowerCase();
    filtered = transactions.filter(t => {
      const vNo = (t.voucherNo || '').toLowerCase();
      const sup = (t.supplier?.name || '').toLowerCase();
      const ref = (t.reference || t.reason || t.notes || '').toLowerCase();
      const itemsStr = (t.items || []).map(i => i.material?.name || '').join(' ').toLowerCase();
      return vNo.includes(s) || sup.includes(s) || ref.includes(s) || itemsStr.includes(s);
    });
  }

  const rows = filtered.map(t => {
    const vt = canonicalVt(t);
    const dateVal = t.date || t.createdAt;
    return {
      _id: t._id,
      voucherNo: t.voucherNo || '—',
      voucherType: vt,
      type: t.type,
      date: dateVal,
      createdAt: t.createdAt,
      status: t.status || 'pending',
      supplier: t.supplier?.name || '—',
      reason: t.reason || t.reference || t.notes || '—',
      items: (t.items || []).map(i => ({
        materialName: i.material?.name || '—',
        code: i.material?.code || '',
        quantity: i.quantity,
        unit: i.material?.unit || i.uom || '',
        unitCost: i.unitCost,
        totalCost: i.totalCost,
      })),
      totalAmount: t.totalAmount || 0,
      subTotal: t.subTotal || 0,
      vatAmount: t.vatAmount || 0,
      performedBy: t.performedBy?.name || '—',
      checkedBy: t.checkedBy?.name || '',
      checkedAt: t.checkedAt || null,
      approvedBy: t.approvedBy?.name || '',
      approvedAt: t.approvedAt || null,
      postedBy: t.postedBy?.name || '',
      postedAt: t.postedAt || null,
    };
  });

  const statusSummary = {
    total: rows.length,
    pending: rows.filter(r => r.status === 'pending').length,
    checked: rows.filter(r => r.status === 'checked').length,
    approved: rows.filter(r => r.status === 'approved').length,
    posted: rows.filter(r => r.status === 'posted').length,
  };

  res.json({
    from: from || null,
    to: to || null,
    month: month || null,
    monthLabel: selectedMonthLabel || null,
    count: rows.length,
    statusSummary,
    transactions: rows,
  });
});

// ── GET /api/reports/monthly-closing ──────────────────────────────────
// Returns monthly stock reconciliation for all 12 calendar months of a given year
const getMonthlyClosingReport = asyncHandler(async (req, res) => {
  const targetYear = parseInt(req.query.year || new Date().getFullYear(), 10);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIdx = now.getMonth();

  const materials = await RawMaterial.find({ isActive: true, deletedAt: null }).lean();
  const materialMap = {};
  materials.forEach(m => {
    materialMap[m._id.toString()] = {
      _id: m._id,
      name: m.name,
      unit: m.unit,
      unitCost: Number(m.unitCost || 0),
      currentStock: Number(m.currentStock || 0),
    };
  });

  const transactions = await StockTransaction.find({ status: { $nin: ['voided', 'deleted'] }, isVoided: { $ne: true }, deletedAt: null }).lean();

  const monthData = [];
  for (let m = 0; m < 12; m++) {
    const monthNum = m + 1;
    const monthStr = `${targetYear}-${String(monthNum).padStart(2, '0')}`;
    const startOfMonth = new Date(targetYear, m, 1, 0, 0, 0, 0);
    const endOfMonth = new Date(targetYear, m + 1, 0, 23, 59, 59, 999);
    const monthName = startOfMonth.toLocaleString('en-US', { month: 'long' });

    const isPast = (targetYear < currentYear) || (targetYear === currentYear && m < currentMonthIdx);
    const isCurrent = (targetYear === currentYear && m === currentMonthIdx);
    const isFuture = (targetYear > currentYear) || (targetYear === currentYear && m > currentMonthIdx);

    monthData.push({
      month: monthStr,
      monthName: `${monthName} ${targetYear}`,
      shortName: monthName.slice(0, 3),
      year: targetYear,
      monthIndex: m,
      startDate: startOfMonth,
      endDate: endOfMonth,
      isPast,
      isCurrent,
      isFuture,
      status: isPast ? 'closed' : (isCurrent ? 'in_progress' : 'upcoming'),
      cashGrvVal: 0,
      creditGrvVal: 0,
      freshBazaarVal: 0,
      posAdjVal: 0,
      totalInwardVal: 0,
      salesVal: 0,
      disposalVal: 0,
      negAdjVal: 0,
      totalOutwardVal: 0,
      inwardQty: 0,
      outwardQty: 0,
      txnCount: 0,
      beginningVal: 0,
      closingVal: 0,
      netChangeVal: 0,
    });
  }

  for (const txn of transactions) {
    const txnDate = new Date(txn.date);
    const txnYear = txnDate.getFullYear();
    const txnMonth = txnDate.getMonth();

    const vt = canonicalVt(txn);
    const isOut = ['disposal', 'neg_adjustment', 'sales_import'].includes(vt) || txn.type === 'out';

    const items = txn.items && txn.items.length > 0
      ? txn.items
      : [{
        material: txn.material,
        quantity: txn.quantity,
        unitCost: txn.unitCost || 0,
        totalCost: txn.totalAmount || ((txn.unitCost || 0) * (txn.quantity || 0)),
      }];

    if (txnYear === targetYear) {
      const bucket = monthData[txnMonth];
      if (bucket) {
        bucket.txnCount++;
        for (const item of items) {
          const mId = item.material?.toString();
          const mat = materialMap[mId];
          const qty = Number(item.quantity || 0);
          const cost = Number(item.totalCost || ((item.unitCost || mat?.unitCost || 0) * qty) || 0);

          if (isOut) {
            bucket.outwardQty += qty;
            bucket.totalOutwardVal += cost;
            if (vt === 'disposal') bucket.disposalVal += cost;
            else if (vt === 'neg_adjustment') bucket.negAdjVal += cost;
            else if (vt === 'sales_import') bucket.salesVal += cost;
          } else {
            bucket.inwardQty += qty;
            bucket.totalInwardVal += cost;
            if (vt === 'cash_grv') bucket.cashGrvVal += cost;
            else if (vt === 'credit_grv') bucket.creditGrvVal += cost;
            else if (vt === 'fresh_bazaar') bucket.freshBazaarVal += cost;
            else if (vt === 'pos_adjustment') bucket.posAdjVal += cost;
          }
        }
      }
    }
  }

  for (const mId in materialMap) {
    const mat = materialMap[mId];
    const unitCost = mat.unitCost;

    const matTxns = [];
    for (const txn of transactions) {
      const items = txn.items && txn.items.length > 0 ? txn.items : [txn];
      for (const it of items) {
        if (it.material?.toString() === mId) {
          const isOut = ['disposal', 'neg_adjustment', 'sales_import'].includes(txn.voucherType) || txn.type === 'out';
          matTxns.push({
            date: new Date(txn.date),
            qty: Number(it.quantity || 0),
            isOut,
          });
        }
      }
    }

    for (let m = 0; m < 12; m++) {
      const bucket = monthData[m];
      if (bucket.isFuture) continue;

      let postNet = 0;
      for (const t of matTxns) {
        if (t.date > bucket.endDate) {
          if (t.isOut) postNet += t.qty;
          else postNet -= t.qty;
        }
      }
      const matClosingStock = Math.max(0, Number((mat.currentStock + postNet).toFixed(4)));
      bucket.closingVal += (matClosingStock * unitCost);

      let postNetStart = 0;
      for (const t of matTxns) {
        if (t.date >= bucket.startDate) {
          if (t.isOut) postNetStart += t.qty;
          else postNetStart -= t.qty;
        }
      }
      const matBeginningStock = Math.max(0, Number((mat.currentStock + postNetStart).toFixed(4)));
      bucket.beginningVal += (matBeginningStock * unitCost);
    }
  }

  monthData.forEach(b => {
    b.beginningVal = Number(b.beginningVal.toFixed(2));
    b.closingVal = Number(b.closingVal.toFixed(2));
    b.totalInwardVal = Number(b.totalInwardVal.toFixed(2));
    b.totalOutwardVal = Number(b.totalOutwardVal.toFixed(2));
    b.netChangeVal = Number((b.totalInwardVal - b.totalOutwardVal).toFixed(2));
  });

  const totalsForYear = {
    totalInward: Number(monthData.reduce((s, m) => s + m.totalInwardVal, 0).toFixed(2)),
    totalOutward: Number(monthData.reduce((s, m) => s + m.totalOutwardVal, 0).toFixed(2)),
    netChange: Number(monthData.reduce((s, m) => s + m.netChangeVal, 0).toFixed(2)),
  };

  res.json({
    year: targetYear,
    currentMonth: `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}`,
    months: monthData,
    totalsForYear,
  });
});

// ── GET /api/reports/stock-balance/serial-bincard ──────────────────────
// Returns articles with expandable batch groups and item transactions,
// calculating running balances accurately per batch based on real database records.
const getSerialBinCardReport = asyncHandler(async (req, res) => {
  let {
    from,
    to,
    month,
    category,
    search,
    status,
    store,
    gsl,
    itemType,
    article,
    activeArticles = 'A',
    enquiryDate,
    dateCriteria = 'at_the_day_of',
    removeZeroBalance,
    transactedArticles,
    fromTime,
    toTime,
    enquiryTime,
    asOfTime,
    time,
  } = req.query;

  const tzOffset = getClientTimezoneOffset(req);
  const now = new Date();
  const effectiveEnquiryDate = enquiryDate || formatLocalDate(now, tzOffset);
  const effectiveFromTime = fromTime || req.query.startTime || null;
  const effectiveToTime = toTime || enquiryTime || asOfTime || time || null;

  let endDate = null;
  let startDate = null;

  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    startDate = parseDateBoundary(`${y}-${String(m).padStart(2, '0')}-01`, 'start', tzOffset, effectiveFromTime);
    const lastDay = new Date(y, m, 0).getDate();
    endDate = parseDateBoundary(`${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`, 'end', tzOffset, effectiveToTime);
  } else if (dateCriteria === 'range' && (from || to)) {
    if (from) startDate = parseDateBoundary(from, 'start', tzOffset, effectiveFromTime);
    if (to) endDate = parseDateBoundary(to, 'end', tzOffset, effectiveToTime);
  } else if (dateCriteria === 'all') {
    startDate = null;
    endDate = null;
  } else if (dateCriteria === 'as_of_date' || dateCriteria === 'at_the_day_of') {
    startDate = null;
    endDate = parseDateBoundary(effectiveEnquiryDate, 'end', tzOffset, effectiveToTime);
  } else {
    startDate = null;
    endDate = parseDateBoundary(effectiveEnquiryDate, 'end', tzOffset, effectiveToTime);
  }

  // Build article filter
  const matFilter = { deletedAt: null };
  if (activeArticles === 'I' || activeArticles === 'inactive') {
    matFilter.isActive = false;
  } else if (activeArticles === 'All' || activeArticles === 'all') {
    // all
  } else {
    matFilter.isActive = true;
  }

  const resolvedType = gsl || itemType;
  if (resolvedType && resolvedType !== 'all' && resolvedType !== 'Item') {
    matFilter.itemType = resolvedType;
  }

  if (category && category !== 'all') {
    matFilter.category = category;
  }

  if (store && store !== 'all' && store.toLowerCase() !== 'all stores') {
    matFilter.storeLocation = { $regex: new RegExp(`^${store.trim()}$`, 'i') };
  }

  if (article && article !== 'all') {
    const mongoose = require('mongoose');
    if (mongoose.Types.ObjectId.isValid(article)) {
      matFilter._id = article;
    } else {
      matFilter.$or = [
        { code: { $regex: article, $options: 'i' } },
        { name: { $regex: article, $options: 'i' } },
      ];
    }
  }

  if (search && search.trim()) {
    const searchRegex = { $regex: search.trim(), $options: 'i' };
    if (matFilter.$or) {
      matFilter.$and = [
        { $or: matFilter.$or },
        { $or: [{ name: searchRegex }, { code: searchRegex }, { category: searchRegex }] },
      ];
      delete matFilter.$or;
    } else {
      matFilter.$or = [
        { name: searchRegex },
        { code: searchRegex },
        { category: searchRegex },
      ];
    }
  }

  const materials = await RawMaterial.find(matFilter).sort({ category: 1, name: 1 }).lean();
  const materialIds = materials.map(m => m._id.toString());
  const materialMap = {};

  materials.forEach(m => {
    materialMap[m._id.toString()] = {
      material: m,
      postPeriodNetChange: 0,
      txnsUpToEndNet: 0,
      rawEntries: [],
      batches: {}, // batchNumber -> { batchNumber, totalDebit, totalCredit, runningBalance, transactions: [] }
    };
  });

  // Fetch all applied transactions so post-period delta & unlogged initial stock anchor Serial BinCard to Stock Balance End Balance
  const txnQuery = {
    $or: [{ status: { $in: ['approved', 'posted'] } }, { stockApplied: true }],
    status: { $nin: ['voided', 'deleted'] },
    isVoided: { $ne: true },
    deletedAt: null,
  };

  const transactions = await StockTransaction.find(txnQuery)
    .populate('supplier', 'name tin contactPerson phone')
    .populate('performedBy', 'name role')
    .populate('checkedBy', 'name role')
    .populate('approvedBy', 'name role')
    .populate('postedBy', 'name role')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  const VOUCHER_LABELS = {
    cash_grv: 'Cash GRV',
    credit_grv: 'Credit GRV',
    fresh_bazaar: 'Fresh Bazaar GRV',
    pos_adjustment: '+ve Adjustment',
    neg_adjustment: '−ve Adjustment',
    psav: '+ve Adjustment',
    nsav: '−ve Adjustment',
    disposal: 'Goods Disposal',
    sales_import: 'Sales Import',
    cash_sale: 'Cash Sale',
    credit_sale: 'Credit Sale',
    cash_sales: 'Cash Sales',
    credit_sales: 'Credit Sales',
  };

  const getScore = (status) => {
    switch (status) {
      case 'posted': return '100% (Posted)';
      case 'approved': return '90% (Approved)';
      case 'checked': return '75% (Checked)';
      case 'pending': return '50% (Pending)';
      default: return '100% (Verified)';
    }
  };

  for (const txn of transactions) {
    const vt = canonicalVt(txn);
    const isOut = isOutTxn(txn, vt);
    const consignee = txn.supplier?.name || txn.customerName || txn.employeeName || txn.consigneeUnit || txn.reason || txn.storeLocation || 'Main Store';
    const txnDate = txn.date || txn.createdAt;
    const txnDateObj = new Date(txnDate);
    const score = getScore(txn.status);

    const items = txn.items && txn.items.length > 0
      ? txn.items
      : [{
        material: txn.material,
        quantity: txn.quantity,
        unitCost: txn.unitCost || 0,
        totalCost: txn.totalAmount || ((txn.unitCost || 0) * (txn.quantity || 0)),
        serialNumber: txn.reference || '',
      }];

    for (const item of items) {
      if (!item.material) continue;
      const mId = item.material.toString();
      const entry = materialMap[mId];
      if (!entry) continue;

      const qty = Number(item.quantity || 0);
      if (qty <= 0) continue;

      const unitAmount = Number(item.unitCost || item.sellingPrice || txn.unitCost || entry.material.unitCost || 0);
      const debitQty = isOut ? 0 : qty;
      const creditQty = isOut ? qty : 0;

      if (endDate && txnDateObj > endDate) {
        entry.postPeriodNetChange += isOut ? qty : -qty;
        continue;
      }

      let batchNumber = '';
      if (item.batchNumber && String(item.batchNumber).trim()) {
        batchNumber = String(item.batchNumber).trim();
      } else if (item.serialNumber && String(item.serialNumber).trim() && !item.serialNumber.startsWith('TXN') && !item.serialNumber.startsWith('SALE') && !item.serialNumber.startsWith('GRV')) {
        batchNumber = String(item.serialNumber).trim();
      } else {
        batchNumber = entry.material.code ? 'BN-' + String(entry.material.code).trim() : 'BN-MAIN';
      }

      entry.txnsUpToEndNet += (debitQty - creditQty);
      entry.rawEntries.push({
        txn,
        vt,
        consignee,
        txnDate,
        txnDateObj,
        score,
        unitAmount,
        debitQty,
        creditQty,
        batchNumber,
      });
    }
  }

  // Construct final articles list anchored to exact closingStock per article
  const articleList = [];
  let grandTotalBalance = 0;
  let grandTotalDebit = 0;
  let grandTotalCredit = 0;

  for (const mId of materialIds) {
    const entry = materialMap[mId];
    const m = entry.material;
    const currentStock = Number(m.currentStock || 0);
    const targetEndBalance = (endDate && endDate < now)
      ? Number((currentStock + entry.postPeriodNetChange).toFixed(4))
      : Number(currentStock.toFixed(4));
    const unloggedInitialStock = Number((targetEndBalance - entry.txnsUpToEndNet).toFixed(4));

    const defaultBatchNumber = m.code ? 'BN-' + String(m.code).trim() : 'BN-MAIN';
    const primaryBatch = entry.rawEntries[0]?.batchNumber || defaultBatchNumber;

    const ensureBatch = (batchNumber, refDate) => {
      if (!entry.batches[batchNumber]) {
        const seedBal = batchNumber === primaryBatch ? unloggedInitialStock : 0;
        entry.batches[batchNumber] = {
          batchNumber,
          totalDebit: 0,
          totalCredit: 0,
          runningBalance: seedBal,
          openingAtStart: seedBal,
          openingRowAdded: false,
          firstDate: refDate,
          transactions: [],
        };
        if (!startDate && Math.abs(seedBal) > 0.0001) {
          entry.batches[batchNumber].openingRowAdded = true;
          entry.batches[batchNumber].totalDebit = seedBal > 0 ? seedBal : 0;
          entry.batches[batchNumber].totalCredit = seedBal < 0 ? Math.abs(seedBal) : 0;
          entry.batches[batchNumber].transactions.push({
            txnId: m._id,
            voucher: 'OPENING-BAL',
            voucherType: 'Opening Balance',
            consignee: m.storeLocation || 'Main Store',
            date: m.createdAt || refDate,
            unitAmount: Number(m.unitCost || 0),
            openingBalance: 0,
            availableStock: seedBal,
            debitQuantity: seedBal > 0 ? seedBal : 0,
            creditQuantity: seedBal < 0 ? Math.abs(seedBal) : 0,
            deductedQuantity: 0,
            balance: seedBal,
            lastBalance: seedBal,
            stockBalance: seedBal,
            score: '100% (Verified)',
            batchNumber,
            articleCode: m.code || '',
            articleName: m.name || '',
            enquiryDate: effectiveEnquiryDate,
          });
        }
      }
      return entry.batches[batchNumber];
    };

    for (const r of entry.rawEntries) {
      const batchObj = ensureBatch(r.batchNumber, r.txnDate);
      const preTxnBal = batchObj.runningBalance;
      batchObj.runningBalance = Number((batchObj.runningBalance + r.debitQty - r.creditQty).toFixed(4));

      if (startDate && r.txnDateObj < startDate) {
        batchObj.openingAtStart = batchObj.runningBalance;
        continue;
      }

      if (startDate && !batchObj.openingRowAdded && Math.abs(batchObj.openingAtStart) > 0.0001) {
        batchObj.openingRowAdded = true;
        const initBal = batchObj.openingAtStart;
        batchObj.totalDebit = Number((batchObj.totalDebit + (initBal > 0 ? initBal : 0)).toFixed(4));
        batchObj.totalCredit = Number((batchObj.totalCredit + (initBal < 0 ? Math.abs(initBal) : 0)).toFixed(4));
        batchObj.transactions.push({
          txnId: m._id,
          voucher: 'OPENING-BAL',
          voucherType: 'Opening Balance',
          consignee: m.storeLocation || 'Main Store',
          date: startDate,
          unitAmount: Number(m.unitCost || 0),
          openingBalance: initBal,
          availableStock: initBal,
          debitQuantity: initBal > 0 ? initBal : 0,
          creditQuantity: initBal < 0 ? Math.abs(initBal) : 0,
          deductedQuantity: 0,
          balance: initBal,
          lastBalance: initBal,
          stockBalance: initBal,
          score: '100% (Verified)',
          batchNumber: r.batchNumber,
          articleCode: m.code || '',
          articleName: m.name || '',
          enquiryDate: effectiveEnquiryDate,
        });
      } else if (startDate && !batchObj.openingRowAdded) {
        batchObj.openingRowAdded = true;
      }

      batchObj.totalDebit = Number((batchObj.totalDebit + r.debitQty).toFixed(4));
      batchObj.totalCredit = Number((batchObj.totalCredit + r.creditQty).toFixed(4));

      batchObj.transactions.push({
        txnId: r.txn._id,
        voucher: r.txn.voucherNo || ('TXN-' + r.txn._id.toString().slice(-6).toUpperCase()),
        voucherType: VOUCHER_LABELS[r.vt] || r.vt,
        consignee: r.consignee,
        date: r.txnDate,
        unitAmount: Number(r.unitAmount.toFixed(2)),
        openingBalance: Number(preTxnBal.toFixed(4)),
        availableStock: Number(preTxnBal.toFixed(4)),
        debitQuantity: r.debitQty,
        creditQuantity: r.creditQty,
        deductedQuantity: r.creditQty,
        balance: batchObj.runningBalance,
        lastBalance: batchObj.runningBalance,
        stockBalance: batchObj.runningBalance,
        score: r.score,
        batchNumber: r.batchNumber,
        articleCode: m.code || '',
        articleName: m.name || '',
        enquiryDate: effectiveEnquiryDate,
      });
    }

    const batchKeys = Object.keys(entry.batches);
    if (batchKeys.length === 0 && Math.abs(targetEndBalance) > 0.0001) {
      ensureBatch(primaryBatch, m.createdAt || new Date());
      if (startDate && !entry.batches[primaryBatch].openingRowAdded) {
        entry.batches[primaryBatch].openingRowAdded = true;
        entry.batches[primaryBatch].transactions.push({
          txnId: m._id,
          voucher: 'OPENING-BAL',
          voucherType: 'Opening Balance',
          consignee: m.storeLocation || 'Main Store',
          date: m.createdAt || startDate,
          unitAmount: Number(m.unitCost || 0),
          debitQuantity: targetEndBalance > 0 ? targetEndBalance : 0,
          creditQuantity: targetEndBalance < 0 ? Math.abs(targetEndBalance) : 0,
          balance: targetEndBalance,
          score: '100% (Verified)',
          batchNumber: primaryBatch,
          enquiryDate: effectiveEnquiryDate,
        });
      }
      batchKeys.push(primaryBatch);
    }

    const batches = batchKeys.map(k => {
      const b = entry.batches[k];
      return {
        batchNumber: b.batchNumber,
        batchBalance: b.runningBalance,
        totalDebit: b.totalDebit,
        totalCredit: b.totalCredit,
        firstDate: b.firstDate,
        transactions: b.transactions,
      };
    });

    const totalBalance = Number(batches.reduce((s, b) => s + b.batchBalance, 0).toFixed(4));
    const totalDebit = Number(batches.reduce((s, b) => s + b.totalDebit, 0).toFixed(4));
    const totalCredit = Number(batches.reduce((s, b) => s + b.totalCredit, 0).toFixed(4));

    // Filters
    const isRemoveZero = removeZeroBalance === 'true' || removeZeroBalance === true || removeZeroBalance === '1';
    if (isRemoveZero && totalBalance <= 0) continue;

    const isTransactedOnly = transactedArticles === 'true' || transactedArticles === true || transactedArticles === '1';
    if (isTransactedOnly && (totalDebit === 0 && totalCredit === 0)) continue;

    grandTotalBalance += totalBalance;
    grandTotalDebit += totalDebit;
    grandTotalCredit += totalCredit;

    articleList.push({
      _id: m._id,
      code: m.code || ('ART-' + m._id.toString().slice(-5).toUpperCase()),
      name: m.name,
      category: m.category || 'General',
      itemType: m.itemType || 'Raw Material',
      unit: m.unit || 'Pcs',
      unitCost: Number(m.unitCost || 0),
      store: m.storeLocation || 'Main Store',
      totalBalance,
      totalDebit,
      totalCredit,
      batchCount: batches.length,
      batches,
    });
  }

  res.json({
    success: true,
    enquiryDate: effectiveEnquiryDate,
    count: articleList.length,
    totals: {
      totalBalance: Number(grandTotalBalance.toFixed(2)),
      totalDebit: Number(grandTotalDebit.toFixed(2)),
      totalCredit: Number(grandTotalCredit.toFixed(2)),
    },
    articles: articleList,
  });
});

module.exports = {
  getDailyReport,
  getVoucherReport,
  getCashGRVReport,
  getCreditGRVReport,
  getDisposalReport,
  getNegAdjReport,
  getPosAdjReport,
  getFreshBazaarReport,
  getStockLevelReport,
  getPurchaseReport,
  getSummaryReport,
  getStockBalanceReport,
  getSerialBinCardReport,
  getItemStockLedger,
  getStockBalanceTransactions,
  getMonthlyClosingReport,
};

