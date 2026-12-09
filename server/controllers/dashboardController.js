const asyncHandler = require('express-async-handler');
const RawMaterial = require('../models/RawMaterial');
const Purchase = require('../models/Purchase');
const StockTransaction = require('../models/StockTransaction');
const SalesRecord = require('../models/SalesRecord');
const Supplier = require('../models/Supplier');
const {
  getClientTimezoneOffset,
  buildDayRange,
  formatLocalDate,
} = require('../utils/dateRangeHelper');

// In-memory cache for ultra-fast instantaneous responses (TTL 25s)
let summaryCache = {
  data: null,
  timestamp: 0,
};
const CACHE_TTL_MS = 25 * 1000;

const invalidateDashboardCache = () => {
  summaryCache = { data: null, timestamp: 0 };
};

const getSummary = asyncHandler(async (req, res) => {
  const isForceRefresh = req.query.refresh === '1' || req.query.force === 'true';

  // Fast path: return cached summary if still valid
  if (!isForceRefresh && summaryCache.data && (Date.now() - summaryCache.timestamp < CACHE_TTL_MS)) {
    return res.json(summaryCache.data);
  }

  const { start: startOfToday, tzOffset } = buildDayRange(null, req);
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const sevenDaysAgo = new Date(startOfToday);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  // Parallel database execution with targeted projection for high speed
  // NOTE: Strictly excludes any soft-deleted (deletedAt != null) or voided/cancelled records
  const [
    materials,
    totalSuppliers,
    todaysPurchases,
    monthPurchases,
    weekTransactions,
    recentTransactions,
    salesTransactions,
    voidedTransactions,
    salesRecords,
  ] = await Promise.all([
    RawMaterial.find({ isActive: true, deletedAt: null })
      .select('name category unit currentStock reorderLevel unitCost')
      .lean(),
    Supplier.countDocuments({ isActive: true, deletedAt: null }),
    Purchase.countDocuments({
      purchaseDate: { $gte: startOfToday },
      deletedAt: null,
      status: { $nin: ['cancelled', 'voided'] },
    }),
    Purchase.find({
      purchaseDate: { $gte: startOfMonth },
      deletedAt: null,
      status: { $nin: ['cancelled', 'voided'] },
    }).select('totalAmount').lean(),
    StockTransaction.find({
      date: { $gte: sevenDaysAgo },
      deletedAt: null,
      status: { $ne: 'voided' },
      isVoided: { $ne: true },
    }).select('date type quantity items').lean(),
    StockTransaction.find({
      deletedAt: null,
      status: { $ne: 'voided' },
      isVoided: { $ne: true },
    })
      .select('voucherType voucherNo type quantity totalAmount totalRevenue date createdAt material items supplier customerName performedBy paymentType reference')
      .populate('material', 'name unit')
      .populate('items.material', 'name unit')
      .populate('supplier', 'name')
      .populate('performedBy', 'name')
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
    StockTransaction.find({
      voucherType: { $in: ['cash_sale', 'cash_sales', 'credit_sale', 'credit_sales', 'sales_import'] },
      deletedAt: null,
      status: { $ne: 'voided' },
      isVoided: { $ne: true },
    }).select('voucherType voucherNo reference paymentType totalAmount totalRevenue date createdAt customerName items').lean(),
    StockTransaction.find({
      $or: [{ deletedAt: { $ne: null } }, { status: 'voided' }, { isVoided: true }],
    }).select('_id voucherNo').lean(),
    SalesRecord.find().select('voucherNo reference source totalRevenue totalAmount saleDate importDate createdAt stockTransaction').lean(),
  ]);

  // ── Unified Cash Sales (CSV) & Credit Sales (CrSV) Classification & Summation ──
  // Deduplicates records and ensures imported transactions with CSV or CrSV map to their respective totals
  let totalCashSales = 0;
  let totalCreditSales = 0;
  let cashSalesCount = 0;
  let creditSalesCount = 0;
  let todayCashSales = 0;
  let todayCreditSales = 0;

  const seenTxnIds = new Set();
  const seenVoucherNos = new Set();

  // 1. Process StockTransactions (both prepared vouchers & imported sales)
  for (const st of (salesTransactions || [])) {
    seenTxnIds.add(st._id.toString());
    if (st.voucherNo) seenVoucherNos.add(st.voucherNo.trim().toUpperCase());

    // Amount: prioritize recorded revenue from sale
    let amt = Number(st.totalRevenue || 0);
    if (!amt) {
      const match = (salesRecords || []).find(sr =>
        (sr.stockTransaction && sr.stockTransaction.toString() === st._id.toString()) ||
        (sr.voucherNo && sr.voucherNo.trim().toUpperCase() === st.voucherNo?.trim().toUpperCase()) ||
        (sr.reference && st.reference && sr.reference.trim().toLowerCase() === st.reference.trim().toLowerCase())
      );
      if (match && (match.totalRevenue || match.totalAmount)) {
        amt = Number(match.totalRevenue || match.totalAmount);
      } else {
        amt = Number(st.totalAmount || 0);
      }
    }

    const vNo = String(st.voucherNo || '').trim();
    const ref = String(st.reference || '').trim();
    const vType = String(st.voucherType || '').trim().toLowerCase();
    const pay = String(st.paymentType || '').trim().toLowerCase();

    // Credit Sales: CrSV, CRSV, CRSALE, credit_sale, paymentType credit
    const isCredit =
      /^(CrSV|CRSV|CRSALE)/i.test(vNo) ||
      /(CrSV|CRSV|credit_sale|credit_sales)/i.test(ref) ||
      vType === 'credit_sale' || vType === 'credit_sales' ||
      pay === 'credit';

    const txDate = st.date || st.createdAt;
    const isToday = txDate && new Date(txDate) >= startOfToday;

    if (isCredit) {
      totalCreditSales += amt;
      creditSalesCount += 1;
      if (isToday) todayCreditSales += amt;
    } else {
      // Cash Sales (CSV, CSALE, sales_import, or default)
      totalCashSales += amt;
      cashSalesCount += 1;
      if (isToday) todayCashSales += amt;
    }
  }

  // 2. Process independent SalesRecords (POS/Excel reports) that have no companion StockTransaction
  const voidedTxnIds = new Set((voidedTransactions || []).map((vt) => String(vt._id)));
  const voidedVoucherNos = new Set(
    (voidedTransactions || []).map((vt) => String(vt.voucherNo || '').trim().toUpperCase()).filter(Boolean)
  );

  for (const sr of (salesRecords || [])) {
    const vNo = String(sr.voucherNo || '').trim().toUpperCase();
    const ref = String(sr.reference || '').trim().toUpperCase();

    // Never count sales records belonging to voided/deleted transactions
    if (sr.stockTransaction && voidedTxnIds.has(sr.stockTransaction.toString())) continue;
    if (vNo && voidedVoucherNos.has(vNo)) continue;
    if (ref && voidedVoucherNos.has(ref)) continue;

    // Prevent double counting if already processed via StockTransaction
    if (vNo && seenVoucherNos.has(vNo)) continue;
    if (ref && seenVoucherNos.has(ref)) continue;
    if (sr.stockTransaction && seenTxnIds.has(sr.stockTransaction.toString())) continue;

    const amt = Number(sr.totalRevenue || sr.totalAmount || 0);
    const saleDate = sr.saleDate || sr.importDate || sr.createdAt;
    const isToday = saleDate && new Date(saleDate) >= startOfToday;

    const isCredit =
      /^(CrSV|CRSV|CRSALE)/i.test(vNo) ||
      /^(CrSV|CRSV|CRSALE)/i.test(ref) ||
      sr.source === 'credit_sale' ||
      sr.paymentType === 'credit';

    if (isCredit) {
      totalCreditSales += amt;
      creditSalesCount += 1;
      if (isToday) todayCreditSales += amt;
    } else {
      totalCashSales += amt;
      cashSalesCount += 1;
      if (isToday) todayCashSales += amt;
    }
  }

  const totalSales = totalCashSales + totalCreditSales;
  const totalSalesCount = cashSalesCount + creditSalesCount;

  const totalMaterials = materials.length;
  const lowStockCount = materials.filter((m) => m.currentStock > 0 && m.currentStock <= m.reorderLevel).length;
  const outOfStockCount = materials.filter((m) => m.currentStock <= 0).length;
  const stockValue = materials.reduce((sum, m) => sum + m.currentStock * (m.unitCost || 0), 0);
  const monthSpend = monthPurchases.reduce((s, p) => s + (p.totalAmount || 0), 0);

  // Build 7-day movement trend in memory (single-pass)
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - i);
    const dateStr = formatLocalDate(d, tzOffset);
    const dayTx = weekTransactions.filter((t) => {
      const txDate = t.date ? formatLocalDate(t.date, tzOffset) : '';
      return txDate === dateStr;
    });

    const stockIn = dayTx.filter((t) => t.type === 'in').reduce((s, t) => {
      const itemsQty = t.items && t.items.length > 0 ? t.items.reduce((acc, it) => acc + (it.quantity || 0), 0) : 0;
      return s + (t.quantity || itemsQty);
    }, 0);

    const stockOut = dayTx.filter((t) => t.type === 'out').reduce((s, t) => {
      const itemsQty = t.items && t.items.length > 0 ? t.items.reduce((acc, it) => acc + (it.quantity || 0), 0) : 0;
      return s + (t.quantity || itemsQty);
    }, 0);

    days.push({ date: dateStr, stockIn, stockOut });
  }

  const todayStr = formatLocalDate(startOfToday, tzOffset);
  const todayTx = weekTransactions.filter((t) => {
    return t.date && formatLocalDate(t.date, tzOffset) === todayStr;
  });
  const todaysStockIn = todayTx.filter((t) => t.type === 'in').reduce((s, t) => {
    const itemsQty = t.items && t.items.length > 0 ? t.items.reduce((acc, it) => acc + (it.quantity || 0), 0) : 0;
    return s + (t.quantity || itemsQty);
  }, 0);
  const todaysStockOut = todayTx.filter((t) => t.type === 'out').reduce((s, t) => {
    const itemsQty = t.items && t.items.length > 0 ? t.items.reduce((acc, it) => acc + (it.quantity || 0), 0) : 0;
    return s + (t.quantity || itemsQty);
  }, 0);

  // Category breakdown for Pie Chart
  const categoryMap = {};
  materials.forEach((m) => {
    const cat = m.category || 'General';
    const val = (m.currentStock || 0) * (m.unitCost || 0);
    if (!categoryMap[cat]) categoryMap[cat] = { name: cat, value: 0, items: 0 };
    categoryMap[cat].value += val;
    categoryMap[cat].items += 1;
  });
  const categoryBreakdown = Object.values(categoryMap)
    .map((c) => ({
      ...c,
      value: Math.round(c.value * 100) / 100,
    }))
    .sort((a, b) => b.value - a.value);

  // Stock health status for radial / donut
  const inStockCount = materials.filter((m) => m.currentStock > m.reorderLevel).length;
  const stockHealth = [
    { name: 'Adequate Stock', value: inStockCount, color: '#10b981' },
    { name: 'Low Stock', value: lowStockCount, color: '#f59e0b' },
    { name: 'Out of Stock', value: outOfStockCount, color: '#ef4444' },
  ];

  // Top valuable materials
  const topValuableItems = materials
    .map((m) => ({
      name: m.name,
      category: m.category,
      unit: m.unit,
      stock: m.currentStock,
      unitCost: m.unitCost || 0,
      totalValue: Math.round((m.currentStock * (m.unitCost || 0)) * 100) / 100,
    }))
    .sort((a, b) => b.totalValue - a.totalValue)
    .slice(0, 5);

  const lowStockItems = materials
    .filter((m) => m.currentStock <= m.reorderLevel)
    .sort((a, b) => a.currentStock - b.currentStock)
    .slice(0, 6);

  const payload = {
    totalMaterials,
    lowStockCount,
    outOfStockCount,
    inStockCount,
    stockValue,
    totalSuppliers,
    todaysPurchases,
    todaysStockIn,
    todaysStockOut,
    monthSpend,
    trend: days,
    categoryBreakdown,
    stockHealth,
    topValuableItems,
    lowStockItems,
    recentTransactions,
    totalCashSales,
    totalCreditSales,
    totalSales,
    cashSalesCount,
    creditSalesCount,
    totalSalesCount,
    todayCashSales,
    todayCreditSales,
  };

  // Cache in server memory
  summaryCache = {
    data: payload,
    timestamp: Date.now(),
  };

  res.json(payload);
});

module.exports = { getSummary, invalidateDashboardCache };

