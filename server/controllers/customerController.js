const asyncHandler = require('express-async-handler');
const Customer = require('../models/Customer');
const StockTransaction = require('../models/StockTransaction');

// @desc    Get all registered and imported customers
// @route   GET /api/customers
// @access  Private
const getCustomers = asyncHandler(async (req, res) => {
  const { search } = req.query;

  // 1. Fetch registered customers
  const query = { isActive: true, deletedAt: null };
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { phone: { $regex: search, $options: 'i' } },
      { address: { $regex: search, $options: 'i' } },
    ];
  }

  const registeredCustomers = await Customer.find(query).sort({ name: 1 }).lean();

  // 2. Fetch unique historical/imported customers from non-deleted transactions
  const txnCustomers = await StockTransaction.aggregate([
    {
      $match: {
        customerName: { $exists: true, $ne: '', $nin: ['Walk-in Customer', null] },
        deletedAt: null,
        status: { $ne: 'voided' },
      },
    },
    {
      $group: {
        _id: '$customerName',
        name: { $first: '$customerName' },
        phone: { $first: '$customerPhone' },
        address: { $first: '$customerAddress' },
        lastTransactionDate: { $max: '$date' },
        transactionCount: { $sum: 1 },
      },
    },
    { $sort: { lastTransactionDate: -1 } },
  ]);

  // 3. Merge: If a customer from transactions is already in registered list, keep registered
  const registeredNames = new Set(registeredCustomers.map((c) => c.name.trim().toLowerCase()));
  const mergedList = registeredCustomers.map((c) => ({
    ...c,
    source: 'registered',
  }));

  for (const txnC of txnCustomers) {
    if (!txnC.name) continue;
    const cleanName = txnC.name.trim().toLowerCase();
    if (!registeredNames.has(cleanName)) {
      // Add as imported customer
      mergedList.push({
        _id: `imported_${encodeURIComponent(txnC.name)}`,
        name: txnC.name.trim(),
        phone: txnC.phone || '',
        address: txnC.address || '',
        email: '',
        customerType: 'regular',
        source: 'imported',
        transactionCount: txnC.transactionCount || 1,
        lastTransactionDate: txnC.lastTransactionDate,
      });
      registeredNames.add(cleanName);
    }
  }

  // Filter if search query exists for imported ones
  let results = mergedList;
  if (search) {
    const s = search.toLowerCase();
    results = results.filter(
      (c) =>
        c.name.toLowerCase().includes(s) ||
        (c.phone && c.phone.includes(s)) ||
        (c.address && c.address.toLowerCase().includes(s))
    );
  }

  // Sort: Registered first, then alphabetical
  results.sort((a, b) => a.name.localeCompare(b.name));

  // Attach live Credit Exposure & Overdue Balance from unpaid Credit Sales Vouchers
  const unpaidCredits = await StockTransaction.find({
    deletedAt: null,
    status: { $ne: 'voided' },
    isZeroed: { $ne: true },
    $or: [
      { voucherType: { $in: ['credit_sale', 'credit_sales'] } },
      { paymentType: 'credit' },
    ],
  })
    .select('customerName totalRevenue grandTotal totalAmount amountPaid dueDate')
    .lean();

  const now = new Date();
  const creditMap = new Map();
  for (const cr of unpaidCredits) {
    const key = String(cr.customerName || '').trim().toLowerCase();
    if (!key) continue;
    const total = Number(cr.totalRevenue || cr.grandTotal || cr.totalAmount || 0);
    const paid = Number(cr.amountPaid || 0);
    const balance = Math.max(0, total - paid);
    if (balance <= 0.01) continue;

    if (!creditMap.has(key)) {
      creditMap.set(key, { currentBalance: 0, overdueBalance: 0, overdueCount: 0 });
    }
    const entry = creditMap.get(key);
    entry.currentBalance += balance;
    if (cr.dueDate && new Date(cr.dueDate) < now) {
      entry.overdueBalance += balance;
      entry.overdueCount += 1;
    }
  }

  const enriched = results.map((c) => {
    const stats = creditMap.get(String(c.name || '').trim().toLowerCase());
    return {
      ...c,
      currentBalance: stats ? Number(stats.currentBalance.toFixed(2)) : 0,
      overdueBalance: stats ? Number(stats.overdueBalance.toFixed(2)) : 0,
      overdueCount: stats ? stats.overdueCount : 0,
    };
  });

  res.json(enriched);
});

// @desc    Create a new customer
// @route   POST /api/customers
// @access  Private
const createCustomer = asyncHandler(async (req, res) => {
  const { name, phone, address, email, tinNumber, customerType, notes, creditLimit } = req.body;

  if (!name || !name.trim()) {
    res.status(400);
    throw new Error('Customer name is required');
  }

  // Check if active customer with same name already exists
  let customer = await Customer.findOne({
    name: { $regex: `^${name.trim()}$`, $options: 'i' },
    isActive: true,
  });

  if (customer) {
    // Update existing customer info
    if (phone) customer.phone = phone.trim();
    if (address) customer.address = address.trim();
    if (email) customer.email = email.trim();
    if (tinNumber) customer.tinNumber = tinNumber.trim();
    if (customerType) customer.customerType = customerType;
    if (creditLimit !== undefined) customer.creditLimit = Number(creditLimit) || 0;
    if (notes) customer.notes = notes;
    await customer.save();
    return res.status(200).json({ ...customer.toObject(), source: 'registered' });
  }

  customer = await Customer.create({
    name: name.trim(),
    phone: phone ? phone.trim() : '',
    address: address ? address.trim() : '',
    email: email ? email.trim() : '',
    tinNumber: tinNumber ? tinNumber.trim() : '',
    customerType: customerType || 'regular',
    notes: notes || '',
    creditLimit: Number(creditLimit) || 0,
    isActive: true,
  });

  res.status(201).json({ ...customer.toObject(), source: 'registered' });
});

// @desc    Update a customer
// @route   PUT /api/customers/:id
// @access  Private
const updateCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id);
  if (!customer) {
    res.status(404);
    throw new Error('Customer not found');
  }

  const { name, phone, address, email, tinNumber, customerType, notes, creditLimit } = req.body;
  if (name) customer.name = name.trim();
  if (phone !== undefined) customer.phone = phone.trim();
  if (address !== undefined) customer.address = address.trim();
  if (email !== undefined) customer.email = email.trim();
  if (tinNumber !== undefined) customer.tinNumber = tinNumber.trim();
  if (customerType) customer.customerType = customerType;
  if (creditLimit !== undefined) customer.creditLimit = Number(creditLimit) || 0;
  if (notes !== undefined) customer.notes = notes;

  await customer.save();
  res.json({ ...customer.toObject(), source: 'registered' });
});

// @desc    Delete a customer (soft-delete to recycle bin)
// @route   DELETE /api/customers/:id
// @access  Private
const deleteCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id);
  if (!customer) {
    res.status(404);
    throw new Error('Customer not found');
  }

  customer.isActive = false;
  customer.deletedAt = new Date();
  customer.deletedBy = req.user?.name || 'System';
  customer.deletedFrom = 'customers';
  await customer.save();

  res.json({ message: 'Customer moved to recycle bin.' });
});

// @desc    Restore a customer (Developer only)
// @route   POST /api/customers/:id/restore
// @access  Private (Developer only)
const restoreCustomer = asyncHandler(async (req, res) => {
  if (req.user?.role !== 'developer') {
    res.status(403);
    throw new Error('Access denied: Only the System Developer & Owner can restore customers.');
  }

  const customer = await Customer.findById(req.params.id);
  if (!customer) {
    res.status(404);
    throw new Error('Customer not found');
  }

  customer.isActive = true;
  customer.deletedAt = null;
  customer.deletedBy = null;
  customer.deletedFrom = null;
  await customer.save();

  res.json({ message: 'Customer restored successfully.', customer });
});

module.exports = {
  getCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  restoreCustomer,
};
