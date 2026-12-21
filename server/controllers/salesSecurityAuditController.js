const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const AuditLog = require('../models/AuditLog');
const StockTransaction = require('../models/StockTransaction');
const Customer = require('../models/Customer');
const RawMaterial = require('../models/RawMaterial');
const User = require('../models/User');
const SalesRecord = require('../models/SalesRecord');
const { updateStockBalance } = require('../utils/stockBalanceHelper');
const { dispatchWebhookEvent } = require('../utils/webhookDispatcher');
const { hasPermission } = require('../middleware/authMiddleware');
const {
  buildRangeFilter,
  formatLocalDate,
} = require('../utils/dateRangeHelper');

// @desc    Get Security Audit Report & User Activity Monitoring
// @route   GET /api/sales-security/report
// @access  Private (Owner, Admin, Manager)
const getSecurityAuditReport = asyncHandler(async (req, res) => {
  const { from, to, action, user: filterUser, includeVoided } = req.query;

  const filter = {};
  if (includeVoided !== 'true') {
    filter.isVoided = { $ne: true };
  }
  if (action && action !== 'all') {
    filter.action = action;
  }
  if (filterUser && filterUser !== 'all') {
    filter.userName = { $regex: filterUser, $options: 'i' };
  }
  if (from || to) {
    const df = buildRangeFilter(from, to, req);
    if (df) filter.createdAt = df;
  }

  // Fetch security logs
  const logs = await AuditLog.find(filter)
    .populate('user', 'name role email')
    .sort({ createdAt: -1 })
    .limit(300)
    .lean();

  // Fetch all Zeroing Vouchers
  const zeroingVouchers = await StockTransaction.find({
    voucherType: 'zeroing',
    deletedAt: null,
  })
    .populate('performedBy', 'name role')
    .populate('approvedBy', 'name role')
    .sort({ date: -1, createdAt: -1 })
    .lean();

  // Calculate Security KPIs
  const totalAuditEvents = logs.length;
  const zeroingCount = zeroingVouchers.length;
  const voidedLogsTotal = await AuditLog.countDocuments({ isVoided: true });
  const voidEventsCount = logs.filter((l) => ['VOID', 'DELETE', 'SOFT_DELETE'].includes(l.action)).length + voidedLogsTotal;
  const authEventsCount = logs.filter((l) => ['APPROVE', 'ROLE_CHANGE', 'PERMISSIONS_CHANGE'].includes(l.action)).length;

  res.json({
    logs,
    zeroingVouchers,
    summary: {
      totalAuditEvents,
      zeroingCount,
      voidEventsCount,
      authEventsCount,
    },
  });
});

// @desc    Void selected security audit logs (System Developer & authorized Admin)
// @route   POST /api/sales-security/logs/void  |  DELETE /api/sales-security/logs/:id
// @access  Private (Developer, authorized Admin)
const voidSecurityLogs = asyncHandler(async (req, res) => {
  if (!req.user) {
    res.status(401);
    throw new Error('Not authorized');
  }

  if (req.user.role === 'developer') {
    // Full System Developer authority
  } else if (req.user.role === 'admin') {
    const allowed = await hasPermission(req.user, 'voidTransactions', null, req.user.company);
    if (!allowed) {
      res.status(403);
      throw new Error('Access denied — No privilege: System Developer/Owner has not granted Admin permission to void security logs (voidTransactions).');
    }
  } else {
    res.status(403);
    throw new Error(`Access denied — No privilege: Only System Developer or an authorized Admin can void security audit logs (${req.user.role} denied).`);
  }

  const rawIds = req.params?.id ? [req.params.id] : (Array.isArray(req.body?.ids) ? req.body.ids : []);
  const ids = rawIds.filter(Boolean);
  if (!ids.length) {
    res.status(400);
    throw new Error('Please select at least one security audit log entry to void.');
  }

  const reason = String(req.body?.reason || `Voided by ${req.user.name} (${req.user.role})`).trim();
  const result = await AuditLog.updateMany(
    { _id: { $in: ids }, isVoided: { $ne: true } },
    {
      $set: {
        isVoided: true,
        voidedAt: new Date(),
        voidedBy: req.user._id,
        voidedByName: req.user.name || req.user.role,
        voidReason: reason,
      },
    }
  );

  res.json({
    message: `${result.modifiedCount || 0} security audit log(s) voided.`,
    voidedCount: result.modifiedCount || 0,
  });
});

// @desc    Execute Zeroing Voucher on an existing transaction
// @route   POST /api/sales-security/zeroing
// @access  Private (Owner, Admin, Manager)
const createZeroingVoucher = asyncHandler(async (req, res) => {
  const { targetVoucherId, reason = 'Transaction Zeroing & Adjustment', notes = '' } = req.body;

  if (!targetVoucherId) {
    res.status(400);
    throw new Error('Target sales voucher ID is required to perform zeroing.');
  }

  const originalTxn = await StockTransaction.findById(targetVoucherId);
  if (!originalTxn) {
    res.status(404);
    throw new Error('Original sales voucher not found.');
  }

  if (originalTxn.isZeroed) {
    res.status(400);
    throw new Error(`Voucher ${originalTxn.voucherNo} has already been zeroed.`);
  }

  const todayStr = formatLocalDate(new Date()).replace(/-/g, '');
  const zeroingVoucherNo = `ZV-${todayStr}-${originalTxn.voucherNo}`;

  // 1. Create the Zeroing Voucher record (reversing the financial effect)
  const zeroingDoc = await StockTransaction.create({
    voucherType: 'zeroing',
    voucherNo: zeroingVoucherNo,
    type: 'in', // reversal of outward sales
    status: 'posted',
    date: new Date(),
    zeroedRef: originalTxn.voucherNo,
    zeroingReason: reason,
    totalRevenue: -Math.abs(Number(originalTxn.totalRevenue || originalTxn.totalAmount || 0)),
    totalAmount: -Math.abs(Number(originalTxn.totalAmount || originalTxn.totalRevenue || 0)),
    subTotal: -Math.abs(Number(originalTxn.subTotal || 0)),
    vatAmount: -Math.abs(Number(originalTxn.vatAmount || 0)),
    customerName: originalTxn.customerName,
    customerPhone: originalTxn.customerPhone,
    customerAddress: originalTxn.customerAddress,
    tin: originalTxn.tin,
    storeLocation: originalTxn.storeLocation || 'Main Store',
    consigneeUnit: originalTxn.consigneeUnit || 'Main Store',
    deviceName: originalTxn.deviceName || 'Web Client',
    assignedRoute: originalTxn.assignedRoute || 'Default Route',
    mrc: originalTxn.mrc || 'SPM00000189',
    fsNo: originalTxn.fsNo,
    fsNumber: originalTxn.fsNumber,
    items: originalTxn.items || [],
    performedBy: req.user?._id,
    approvedBy: req.user?._id,
    notes: `Zeroing voucher reversing ${originalTxn.voucherNo}: ${reason}. ${notes}`,
  });

  // 2. Mark original voucher as zeroed
  originalTxn.isZeroed = true;
  originalTxn.zeroedAt = new Date();
  originalTxn.zeroedBy = req.user?.name || 'Administrator';
  originalTxn.zeroingReason = reason;
  originalTxn.status = 'voided';
  await originalTxn.save();

  // 3. Reverse inventory movement if stock was previously deducted
  if (originalTxn.stockApplied && Array.isArray(originalTxn.items)) {
    for (const item of originalTxn.items) {
      if (item.material && item.quantity > 0) {
        await updateStockBalance({
          materialId: item.material,
          storeLocation: item.storeLocation || originalTxn.storeLocation || 'Main Store',
          quantityChange: Number(item.quantity), // Add back into stock
          type: 'in',
          user: req.user,
        }).catch((err) => console.warn('Failed to reverse stock balance on zeroing:', err.message));
      }
    }
  }

  // 4. Record Security Audit Log
  await AuditLog.create({
    user: req.user?._id,
    userName: req.user?.name || 'System',
    userRole: req.user?.role || 'user',
    action: 'ZEROING',
    module: 'security',
    resourceId: zeroingDoc._id.toString(),
    resourceName: zeroingVoucherNo,
    details: {
      zeroingVoucherNo,
      originalVoucherNo: originalTxn.voucherNo,
      reversedAmount: originalTxn.totalRevenue || originalTxn.totalAmount,
      reason,
      performedBy: req.user?.name,
    },
    ip: req.ip || '',
  }).catch(() => {});

  dispatchWebhookEvent('audit.zeroing', {
    zeroingVoucherNo,
    originalVoucherNo: originalTxn.voucherNo,
    reversedAmount: originalTxn.totalRevenue || originalTxn.totalAmount,
    reason,
    performedBy: req.user?.name || 'System',
  });
  dispatchWebhookEvent('stock.updated', {
    voucherNo: zeroingVoucherNo,
    voucherType: 'zeroing',
    reversed: true,
    storeLocation: originalTxn.storeLocation || 'Main Store',
  });

  res.status(201).json({
    message: `Voucher ${originalTxn.voucherNo} successfully zeroed. Zeroing Voucher: ${zeroingVoucherNo}`,
    zeroingVoucher: zeroingDoc,
    originalVoucher: originalTxn,
  });
});

// Helper: verify user's password when password-based authorization is supplied/required
const verifyAuthPassword = async (userId, password) => {
  const userDoc = await User.findById(userId).select('+password');
  if (!userDoc || !password) return null;
  let ok = await bcrypt.compare(password, userDoc.password);
  if (!ok && typeof password === 'string' && password.trim() !== password) {
    ok = await bcrypt.compare(password.trim(), userDoc.password);
  }
  return ok ? userDoc : null;
};

const canEditOrAuthorizeCreditPayment = async (user) => {
  if (!user) return false;
  if (user.role === 'developer' || user.role === 'admin') return true;
  const [canEdit, canApproveCredit, canApproveGoods] = await Promise.all([
    hasPermission(user, 'creditSales', 'edit'),
    hasPermission(user, 'creditSales', 'approve'),
    hasPermission(user, 'approveGoods'),
  ]);
  return Boolean(canEdit || canApproveCredit || canApproveGoods);
};

// @desc    Record customer collection / payment on Credit Sales Voucher
// @route   POST /api/sales-security/collect-credit
// @access  Private
const recordCreditCollection = asyncHandler(async (req, res) => {
  const {
    voucherId,
    amount,
    paymentMethod = 'Cash',
    reference = '',
    note = '',
    paymentStatus: requestedStatus,
    authorizeApproval = false,
    approveVoucher = false,
    password = '',
  } = req.body;

  const paymentAmount = Number(amount);
  if (!voucherId || isNaN(paymentAmount) || paymentAmount <= 0) {
    res.status(400);
    throw new Error('Valid voucher ID and payment amount greater than zero are required.');
  }

  const voucher = await StockTransaction.findById(voucherId);
  if (!voucher || voucher.deletedAt) {
    res.status(404);
    throw new Error('Credit sales voucher not found.');
  }

  if (voucher.status === 'voided' || voucher.isVoided) {
    res.status(400);
    throw new Error('Cannot record collections on a canceled/voided credit voucher.');
  }

  if ((requestedStatus || authorizeApproval || approveVoucher) && !(await canEditOrAuthorizeCreditPayment(req.user))) {
    res.status(403);
    throw new Error('Access Denied: You do not have privilege to authorize or override credit payment status.');
  }

  if (password) {
    const authUser = await verifyAuthPassword(req.user._id, password);
    if (!authUser) {
      res.status(401);
      throw new Error('Authorization failed: Incorrect password.');
    }
  }

  const grandTotal = Number(voucher.totalRevenue || voucher.grandTotal || voucher.totalAmount || 0);
  const currentPaid = Number(voucher.amountPaid || 0);
  const newPaidTotal = Math.round((currentPaid + paymentAmount) * 100) / 100;
  const remainingBalance = Math.max(0, Math.round((grandTotal - newPaidTotal) * 100) / 100);

  const validStatuses = ['paid', 'partial', 'unpaid'];
  const autoStatus = remainingBalance <= 0.01 ? 'paid' : (newPaidTotal > 0 ? 'partial' : 'unpaid');
  const finalStatus = requestedStatus && validStatuses.includes(requestedStatus) ? requestedStatus : autoStatus;

  voucher.amountPaid = newPaidTotal;
  voucher.paymentStatus = finalStatus;

  if (authorizeApproval || approveVoucher || requestedStatus) {
    voucher.paymentAuthorizedBy = req.user?.name || 'Authorized User';
    voucher.paymentAuthorizedAt = new Date();
    if (note) voucher.paymentAuthorizationNote = note;
  }

  if (approveVoucher && ['pending', 'checked'].includes(voucher.status)) {
    voucher.status = 'approved';
    voucher.approvedBy = req.user._id;
    voucher.approvedAt = new Date();
  }

  // Append payment receipt
  if (!Array.isArray(voucher.collectionPayments)) {
    voucher.collectionPayments = [];
  }
  voucher.collectionPayments.push({
    amount: paymentAmount,
    date: new Date(),
    receivedBy: req.user?.name || 'Cashier',
    paymentMethod,
    note,
    reference: reference || `COL-${new Date().getTime().toString().slice(-6)}`,
    ...(authorizeApproval || approveVoucher ? { authorizedBy: req.user?.name || 'Authorized User', authorizedAt: new Date() } : {}),
  });

  voucher.trail = voucher.trail || [];
  voucher.trail.push({
    action: authorizeApproval || approveVoucher ? 'payment_authorized' : 'payment',
    by: req.user._id,
    byName: req.user?.name || 'System',
    byRole: req.user?.role || 'user',
    at: new Date(),
    note: `Collected ETB ${paymentAmount.toFixed(2)} via ${paymentMethod}. Status: ${finalStatus}. Total Paid: ETB ${newPaidTotal.toFixed(2)} / ${grandTotal.toFixed(2)}${approveVoucher ? ' (Voucher Approved)' : ''}`,
  });

  await voucher.save();

  try {
    await SalesRecord.updateOne(
      { stockTransaction: voucher._id },
      { $set: { paymentStatus: voucher.paymentStatus, amountPaid: voucher.amountPaid } }
    );
  } catch { /* non-blocking sync */ }

  // Audit Log Entry
  await AuditLog.create({
    user: req.user?._id,
    userName: req.user?.name || 'System',
    userRole: req.user?.role || 'user',
    action: 'CREDIT_COLLECTION',
    module: 'salesMarketing',
    resourceId: voucher._id.toString(),
    resourceName: voucher.voucherNo,
    details: {
      voucherNo: voucher.voucherNo,
      customerName: voucher.customerName,
      paymentAmount,
      totalPaid: newPaidTotal,
      remainingBalance,
      paymentStatus: finalStatus,
      paymentMethod,
      reference,
      authorized: Boolean(authorizeApproval || approveVoucher),
    },
    ip: req.ip || '',
  }).catch(() => {});

  res.json({
    message: `Collection of ETB ${paymentAmount.toLocaleString()} recorded (${finalStatus.toUpperCase()}) for ${voucher.voucherNo}.`,
    voucher,
    remainingBalance,
  });
});

// @desc    Edit or authorize credit payment status (paid / partial / unpaid) & collection history for approval
// @route   PUT /api/sales-security/collect-credit/:voucherId
// @access  Private (Authorized Edit / Approve users)
const updateCreditPaymentStatus = asyncHandler(async (req, res) => {
  const { voucherId } = req.params;
  const {
    paymentStatus: requestedStatus,
    amountPaid: requestedAmountPaid,
    settleFullBalance = false,
    editPaymentId,
    deletePaymentId,
    editAmount,
    editPaymentMethod,
    editReference,
    editNote,
    authorizationNote = '',
    approveVoucher = false,
    password = '',
  } = req.body;

  if (!(await canEditOrAuthorizeCreditPayment(req.user))) {
    res.status(403);
    throw new Error('Access Denied: Your role does not have privilege to edit or authorize credit payment status.');
  }

  const voucher = await StockTransaction.findById(voucherId);
  if (!voucher || voucher.deletedAt) {
    res.status(404);
    throw new Error('Credit sales voucher not found.');
  }

  if (voucher.status === 'voided' || voucher.isVoided) {
    res.status(400);
    throw new Error('Cannot edit or authorize payments on a canceled/voided credit voucher.');
  }

  if (password) {
    const authUser = await verifyAuthPassword(req.user._id, password);
    if (!authUser) {
      res.status(401);
      throw new Error('Authorization failed: Incorrect password.');
    }
  } else if (approveVoucher && req.user?.role !== 'developer') {
    res.status(400);
    throw new Error('Your password is required to authorize & approve this credit voucher.');
  }

  const grandTotal = Number(voucher.totalRevenue || voucher.grandTotal || voucher.totalAmount || 0);
  if (!Array.isArray(voucher.collectionPayments)) {
    voucher.collectionPayments = [];
  }

  let paymentsModified = false;

  if (deletePaymentId) {
    const prevLen = voucher.collectionPayments.length;
    voucher.collectionPayments = voucher.collectionPayments.filter(
      (p) => String(p._id) !== String(deletePaymentId)
    );
    if (voucher.collectionPayments.length !== prevLen) {
      paymentsModified = true;
    }
  }

  if (editPaymentId) {
    const targetPay = voucher.collectionPayments.find(
      (p) => String(p._id) === String(editPaymentId)
    );
    if (!targetPay) {
      res.status(404);
      throw new Error('Collection payment entry not found.');
    }
    const nextAmt = Number(editAmount);
    if (isNaN(nextAmt) || nextAmt <= 0) {
      res.status(400);
      throw new Error('Edited payment amount must be greater than zero.');
    }
    targetPay.amount = nextAmt;
    if (editPaymentMethod !== undefined) targetPay.paymentMethod = editPaymentMethod;
    if (editReference !== undefined) targetPay.reference = editReference;
    if (editNote !== undefined) targetPay.note = editNote;
    targetPay.authorizedBy = req.user?.name || 'Authorized User';
    targetPay.authorizedAt = new Date();
    paymentsModified = true;
  }

  let nextAmountPaid = Number(voucher.amountPaid || 0);
  if (settleFullBalance) {
    const gap = Math.max(0, Math.round((grandTotal - nextAmountPaid) * 100) / 100);
    if (gap > 0.01) {
      voucher.collectionPayments.push({
        amount: gap,
        date: new Date(),
        receivedBy: req.user?.name || 'Authorized User',
        paymentMethod: 'Cash',
        note: authorizationNote || 'Full balance settlement authorized',
        reference: `AUTH-${new Date().getTime().toString().slice(-6)}`,
        authorizedBy: req.user?.name || 'Authorized User',
        authorizedAt: new Date(),
      });
    }
    nextAmountPaid = grandTotal;
  } else if (requestedAmountPaid !== undefined && requestedAmountPaid !== null && requestedAmountPaid !== '') {
    const parsedPaid = Number(requestedAmountPaid);
    if (isNaN(parsedPaid) || parsedPaid < 0) {
      res.status(400);
      throw new Error('Amount paid must be zero or greater.');
    }
    nextAmountPaid = Math.round(parsedPaid * 100) / 100;
  } else if (paymentsModified) {
    nextAmountPaid = Math.round(
      voucher.collectionPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100
    ) / 100;
  }

  const remainingBalance = Math.max(0, Math.round((grandTotal - nextAmountPaid) * 100) / 100);
  const validStatuses = ['paid', 'partial', 'unpaid'];
  const autoStatus = remainingBalance <= 0.01 && grandTotal > 0 ? 'paid' : (nextAmountPaid > 0 ? 'partial' : 'unpaid');
  const nextStatus = requestedStatus && validStatuses.includes(requestedStatus) ? requestedStatus : autoStatus;

  voucher.amountPaid = nextAmountPaid;
  voucher.paymentStatus = nextStatus;
  voucher.paymentAuthorizedBy = req.user?.name || 'Authorized User';
  voucher.paymentAuthorizedAt = new Date();
  voucher.paymentAuthorizationNote = authorizationNote || '';

  let voucherApprovedNow = false;
  if (approveVoucher && ['pending', 'checked'].includes(voucher.status)) {
    voucher.status = 'approved';
    voucher.approvedBy = req.user._id;
    voucher.approvedAt = new Date();
    voucherApprovedNow = true;
  }

  voucher.trail = voucher.trail || [];
  voucher.trail.push({
    action: voucherApprovedNow ? 'approved' : 'payment_authorized',
    by: req.user._id,
    byName: req.user?.name || 'System',
    byRole: req.user?.role || 'user',
    at: new Date(),
    note: `Credit payment status authorized as "${nextStatus.toUpperCase()}" (Paid: ETB ${nextAmountPaid.toFixed(2)}, Unpaid: ETB ${remainingBalance.toFixed(2)})${authorizationNote ? ` — ${authorizationNote}` : ''}${voucherApprovedNow ? ' [Voucher Approved]' : ''}`,
  });

  await voucher.save();

  try {
    await SalesRecord.updateOne(
      { stockTransaction: voucher._id },
      { $set: { paymentStatus: voucher.paymentStatus, amountPaid: voucher.amountPaid } }
    );
  } catch { /* non-blocking sync */ }

  await AuditLog.create({
    user: req.user?._id,
    userName: req.user?.name || 'System',
    userRole: req.user?.role || 'user',
    action: 'CREDIT_COLLECTION',
    module: 'salesMarketing',
    resourceId: voucher._id.toString(),
    resourceName: voucher.voucherNo,
    details: {
      voucherNo: voucher.voucherNo,
      customerName: voucher.customerName,
      totalPaid: nextAmountPaid,
      remainingBalance,
      paymentStatus: nextStatus,
      authorizationNote,
      voucherApprovedNow,
      paymentsModified,
    },
    ip: req.ip || '',
  }).catch(() => {});

  res.json({
    message: `Credit payment status updated to ${nextStatus.toUpperCase()} for ${voucher.voucherNo}.${voucherApprovedNow ? ' Voucher approved.' : ''}`,
    voucher,
    remainingBalance,
  });
});

// @desc    Get Customer Credit Ledger
// @route   GET /api/sales-security/credit-ledger
// @access  Private
const getCustomerCreditLedger = asyncHandler(async (req, res) => {
  const { customerName } = req.query;

  const matchFilter = {
    deletedAt: null,
    status: { $ne: 'voided' },
    voucherType: { $in: ['credit_sale', 'credit_sales'] },
  };

  if (customerName && customerName !== 'all') {
    matchFilter.customerName = { $regex: customerName, $options: 'i' };
  }

  const creditVouchers = await StockTransaction.find(matchFilter)
    .sort({ date: -1 })
    .lean();

  const customerMap = new Map();

  creditVouchers.forEach((v) => {
    const cName = v.customerName || v.customer?.name || 'Walk-in Customer';
    if (!customerMap.has(cName)) {
      customerMap.set(cName, {
        customerName: cName,
        customerPhone: v.customerPhone || '',
        customerAddress: v.customerAddress || '',
        tin: v.tin || '',
        assignedRoute: v.assignedRoute || 'Default Route',
        totalInvoices: 0,
        totalCreditAmount: 0,
        totalCollected: 0,
        outstandingBalance: 0,
        invoices: [],
      });
    }

    const entry = customerMap.get(cName);
    const invoiceTotal = Number(v.totalRevenue || v.totalAmount || 0);
    const paid = Number(v.amountPaid || 0);
    const balance = Math.max(0, invoiceTotal - paid);

    entry.totalInvoices++;
    entry.totalCreditAmount += invoiceTotal;
    entry.totalCollected += paid;
    entry.outstandingBalance += balance;
    entry.invoices.push({
      _id: v._id,
      voucherNo: v.voucherNo,
      date: v.date,
      dueDate: v.dueDate,
      totalAmount: invoiceTotal,
      amountPaid: paid,
      remainingBalance: balance,
      paymentStatus: v.paymentStatus || 'unpaid',
      collectionPayments: v.collectionPayments || [],
    });
  });

  const ledger = Array.from(customerMap.values());
  ledger.sort((a, b) => b.outstandingBalance - a.outstandingBalance);

  res.json(ledger);
});

module.exports = {
  getSecurityAuditReport,
  voidSecurityLogs,
  createZeroingVoucher,
  recordCreditCollection,
  updateCreditPaymentStatus,
  getCustomerCreditLedger,
};

