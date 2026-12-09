const asyncHandler = require('express-async-handler');
const Consumption = require('../models/Consumption');
const { CONSUMPTION_CATEGORIES, CATEGORY_LABELS } = require('../models/Consumption');
const Product = require('../models/Product');
const RawMaterial = require('../models/RawMaterial');
const { invalidateDashboardCache } = require('./dashboardController');
const tg = require('../utils/telegramNotifier');
const notify = require('../utils/notificationHelper');

// ── Auto voucher number (ignores voided / cleared records; restarts at 00001 when empty) ──
const generateVoucherNo = async () => {
  const active = await Consumption.find({
    deletedAt: null,
    status: { $ne: 'voided' },
  }).select('voucherNo').lean();

  if (!active.length) return 'CONS-00001';

  let maxNum = 0;
  for (const doc of active) {
    const match = String(doc.voucherNo || '').match(/(\d+)/);
    if (match) {
      const val = parseInt(match[1], 10);
      if (val > maxNum) maxNum = val;
    }
  }
  const nextSeq = Math.max(maxNum + 1, active.length + 1);
  return `CONS-${String(nextSeq).padStart(5, '0')}`;
};

// ── Helper: deduct Items based on product recipes ─────────
async function applyConsumptionStock(items, reverse = false) {
  for (const item of items) {
    const product = await Product.findById(item.product)
      .populate('ingredients.material', 'name unit currentStock unitCost');
    if (!product) continue;

    for (const ing of product.ingredients) {
      const mat = await RawMaterial.findById(ing.material._id || ing.material);
      if (!mat) continue;
      const qty = ing.quantity * item.quantity;
      mat.currentStock += reverse ? qty : -qty;
      await mat.save();
    }
  }
}

// ── GET /api/consumption ──────────────────────────────────────────
const getConsumptions = asyncHandler(async (req, res) => {
  const { category, status, from, to } = req.query;
  // No deletedAt filter in DB query — filter in JS to handle all storage variants
  const filter = {};
  if (category) filter.category = category;
  if (status) filter.status = status;
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = new Date(from);
    if (to) filter.date.$lte = new Date(new Date(to).setHours(23, 59, 59, 999));
  }

  const records = await Consumption.find(filter)
    .populate('items.product', 'name code uom')
    .populate('performedBy', 'name')
    .populate('approvedBy', 'name')
    .sort({ date: -1 })
    .lean();

  // Filter out soft-deleted records in JS (handles null, undefined, and missing field)
  const active = (records || []).filter(r => !r.deletedAt);
  res.json(active);
});

// ── GET /api/consumption/:id ──────────────────────────────────────
const getConsumptionById = asyncHandler(async (req, res) => {
  const record = await Consumption.findById(req.params.id)
    .populate({ path: 'items.product', populate: { path: 'ingredients.material', select: 'name unit unitCost' } })
    .populate('performedBy', 'name role')
    .populate('approvedBy', 'name role')
    .populate('trail.by', 'name')
    .lean();
  if (!record) { res.status(404); throw new Error('Consumption record not found'); }
  res.json(record);
});

// ── POST /api/consumption ─────────────────────────────────────────
const createConsumption = asyncHandler(async (req, res) => {
  const {
    category, date, beneficiary, pax, department,
    items = [], notes, voucherNo,
  } = req.body;

  if (!category || !CONSUMPTION_CATEGORIES.includes(category)) {
    res.status(400); throw new Error('Invalid category');
  }
  if (!items.length) { res.status(400); throw new Error('At least one product is required'); }

  // Resolve products + compute costs
  let totalRecipeCost = 0;
  const resolvedItems = [];
  for (const item of items) {
    const product = await Product.findById(item.product)
      .populate('ingredients.material', 'name unit unitCost');
    if (!product) { res.status(404); throw new Error(`Product not found: ${item.product}`); }

    const recipeCost = (product.ingredients || []).reduce((sum, ing) =>
      sum + (ing.material?.unitCost ?? 0) * ing.quantity, 0);
    const totalCost = recipeCost * Number(item.quantity);
    totalRecipeCost += totalCost;

    resolvedItems.push({
      product: product._id,
      quantity: Number(item.quantity),
      recipeCost,
      totalCost,
    });
  }

  const record = await Consumption.create({
    voucherNo: voucherNo || (await generateVoucherNo()),
    category,
    date: date ? new Date(date) : new Date(),
    beneficiary: beneficiary || '',
    pax: Number(pax) || 1,
    department: department || '',
    items: resolvedItems,
    totalRecipeCost,
    notes: notes || '',
    performedBy: req.user._id,
    status: 'pending',
    trail: [{ action: 'pending', by: req.user._id, byName: req.user.name, byRole: req.user.role }],
  });

  // NOTE: Stock is NOT deducted on creation — only on approval (same rule as transactions)

  const populated = await Consumption.findById(record._id)
    .populate('items.product', 'name code uom')
    .populate('performedBy', 'name')
    .lean();

  invalidateDashboardCache();
  tg.notifyConsumptionCreated(populated, req.user);
  notify.push({ type: 'consumption', title: 'New Consumption Record', message: `${req.user.name} created consumption voucher ${populated.voucherNo}`, icon: '🍽️', link: '/consumption', severity: 'info', userId: req.user._id });
  res.status(201).json(populated);
});

// ── PUT /api/consumption/:id ──────────────────────────────────────
const updateConsumption = asyncHandler(async (req, res) => {
  const record = await Consumption.findById(req.params.id);
  if (!record) { res.status(404); throw new Error('Record not found'); }
  if (record.status !== 'pending' && req.user?.role !== 'developer') {
    res.status(400); throw new Error('Only pending records can be edited');
  }

  const { category, date, beneficiary, pax, department, items, notes } = req.body;

  if (items && items.length) {
    let totalRecipeCost = 0;
    const resolvedItems = [];
    for (const item of items) {
      const product = await Product.findById(item.product)
        .populate('ingredients.material', 'name unit unitCost');
      if (!product) { res.status(404); throw new Error(`Product not found: ${item.product}`); }
      const recipeCost = (product.ingredients || []).reduce((s, ing) =>
        s + (ing.material?.unitCost ?? 0) * ing.quantity, 0);
      const totalCost = recipeCost * Number(item.quantity);
      totalRecipeCost += totalCost;
      resolvedItems.push({ product: product._id, quantity: Number(item.quantity), recipeCost, totalCost });
    }
    record.items = resolvedItems;
    record.totalRecipeCost = totalRecipeCost;
  }

  if (category) record.category = category;
  if (date) record.date = new Date(date);
  if (beneficiary !== undefined) record.beneficiary = beneficiary;
  if (pax) record.pax = Number(pax);
  if (department !== undefined) record.department = department;
  if (notes !== undefined) record.notes = notes;

  await record.save();
  const populated = await Consumption.findById(record._id)
    .populate('items.product', 'name code uom')
    .populate('performedBy', 'name')
    .lean();

  invalidateDashboardCache();
  res.json(populated);
});

// ── POST /api/consumption/:id/approve ────────────────────────────
const approveConsumption = asyncHandler(async (req, res) => {
  const { note = '', password } = req.body;
  if (!password) {
    res.status(400);
    throw new Error('Password is required. Please enter your login password to authorize this action.');
  }
  const User = require('../models/User');
  const user = await User.findById(req.user._id).select('+password');
  let ok = user && password ? await bcrypt.compare(password, user.password) : false;
  if (!ok && typeof password === 'string' && password.trim() !== password) {
    ok = await bcrypt.compare(password.trim(), user.password);
  }
  if (!ok) {
    res.status(403);
    throw new Error('Incorrect password. Please re-enter your password to proceed.');
  }

  const record = await Consumption.findById(req.params.id);
  if (!record) { res.status(404); throw new Error('Record not found'); }
  if (record.status !== 'pending') {
    res.status(400); throw new Error(`Cannot approve a record in "${record.status}" status`);
  }

  // Deduct Items from stock
  await applyConsumptionStock(record.items);

  record.status = 'approved';
  record.approvedBy = req.user._id;
  record.approvedAt = new Date();
  record.trail.push({ action: 'approved', by: req.user._id, byName: req.user.name, byRole: req.user.role, note });
  await record.save();

  const populated = await Consumption.findById(record._id)
    .populate('items.product', 'name code uom')
    .populate('performedBy approvedBy', 'name')
    .lean();

  invalidateDashboardCache();
  tg.notifyConsumptionApproved(populated, req.user);
  notify.push({ type: 'consumption', title: 'Consumption Approved', message: `${req.user.name} approved ${populated.voucherNo} — stock deducted`, icon: '✅', link: '/consumption', severity: 'success', userId: req.user._id });
  res.json({ message: 'Consumption approved and stock deducted.', record: populated });
});

// ── POST /api/consumption/:id/void ───────────────────────────────
const voidConsumption = asyncHandler(async (req, res) => {
  const { note = '', password } = req.body;
  if (!password) {
    res.status(400);
    throw new Error('Password is required. Please enter your login password to authorize this action.');
  }
  const User = require('../models/User');
  const user = await User.findById(req.user._id).select('+password');
  let ok = user && password ? await bcrypt.compare(password, user.password) : false;
  if (!ok && typeof password === 'string' && password.trim() !== password) {
    ok = await bcrypt.compare(password.trim(), user.password);
  }
  if (!ok) {
    res.status(403);
    throw new Error('Incorrect password. Please re-enter your password to proceed.');
  }

  const record = await Consumption.findById(req.params.id);
  if (!record) { res.status(404); throw new Error('Record not found'); }
  if (record.status === 'voided') { res.status(400); throw new Error('Already voided'); }

  // Reverse stock only if it was approved
  if (record.status === 'approved') {
    await applyConsumptionStock(record.items, true); // reverse = true
  }

  record.status = 'voided';
  // Move voided consumption to recycle bin
  record.deletedAt = new Date();
  record.deletedBy = req.user?.name || 'System';
  record.trail.push({ action: 'voided', by: req.user._id, byName: req.user.name, byRole: req.user.role, note });
  await record.save();

  invalidateDashboardCache();
  tg.notifyConsumptionVoided(record, req.user);
  notify.push({ type: 'consumption', title: 'Consumption Voided', message: `${req.user.name} voided voucher ${record.voucherNo}`, icon: '🔴', link: '/consumption', severity: 'warning', userId: req.user._id });
  res.json({ message: 'Consumption voided.', record });
});

// ── DELETE /api/consumption/:id ───────────────────────────────────
const deleteConsumption = asyncHandler(async (req, res) => {
  const record = await Consumption.findById(req.params.id);
  if (!record) { res.status(404); throw new Error('Record not found'); }
  if (!['pending', 'voided'].includes(record.status) && req.user?.role !== 'developer') {
    res.status(400); throw new Error('Only pending or voided records can be deleted');
  }
  record.deletedAt = new Date();
  record.deletedBy = req.user?.name || 'System';
  await record.save();
  tg.notifyConsumptionDeleted(record, req.user);
  notify.push({ type: 'consumption', title: 'Consumption Deleted', message: `${req.user.name} deleted voucher ${record.voucherNo}`, icon: '🗑️', link: '/consumption', severity: 'warning', userId: req.user._id });
  res.json({ message: 'Moved to recycle bin.' });
});

// ── POST /api/consumption/:id/restore (Developer only) ────────────
const restoreConsumption = asyncHandler(async (req, res) => {
  if (req.user?.role !== 'developer') {
    res.status(403);
    throw new Error('Access denied: Only the System Developer & Owner can restore consumption records.');
  }
  const record = await Consumption.findById(req.params.id);
  if (!record) { res.status(404); throw new Error('Record not found'); }
  record.deletedAt = null;
  record.deletedBy = null;
  if (record.status === 'voided') {
    record.status = 'pending';
  }
  record.trail = record.trail || [];
  record.trail.push({
    action: 'restored',
    by: req.user._id,
    byName: req.user.name,
    byRole: req.user.role,
    note: 'Restored from Recycle Bin by Developer & Owner',
  });
  await record.save();
  invalidateDashboardCache();
  res.json({ message: 'Consumption record restored.', record });
});

// ── GET /api/consumption/summary ─────────────────────────────────
// Monthly summary by category for reports/analytics
const getConsumptionSummary = asyncHandler(async (req, res) => {
  const { year, month } = req.query;
  const now = new Date();
  const y = Number(year || now.getFullYear());
  const m = Number(month || now.getMonth() + 1);

  const from = new Date(y, m - 1, 1);
  const to = new Date(y, m, 0, 23, 59, 59);

  const records = await Consumption.find({
    $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }],
    status: 'approved',
    date: { $gte: from, $lte: to },
  });

  const summary = {};
  for (const cat of CONSUMPTION_CATEGORIES) {
    const catRecords = records.filter(r => r.category === cat);
    summary[cat] = {
      label: CATEGORY_LABELS[cat],
      count: catRecords.length,
      pax: catRecords.reduce((s, r) => s + (r.pax || 0), 0),
      totalCost: catRecords.reduce((s, r) => s + (r.totalRecipeCost || 0), 0),
    };
  }

  res.json({
    year: y,
    month: m,
    totalCost: (records || []).reduce((s, r) => s + (r.totalRecipeCost || 0), 0),
    totalRecords: records.length,
    byCategory: summary,
  });
});

module.exports = {
  getConsumptions,
  getConsumptionById,
  createConsumption,
  updateConsumption,
  approveConsumption,
  voidConsumption,
  deleteConsumption,
  restoreConsumption,
  getConsumptionSummary,
};
