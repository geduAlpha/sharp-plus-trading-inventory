const mongoose = require('mongoose');

/*
  voucherType drives all business logic:
  ─────────────────────────────────────────────────────────────────────
  cash_grv       Cash Goods Receiving Voucher     → stock IN  (paid cash)
  credit_grv     Credit Goods Receiving Voucher   → stock IN  (on credit)
  disposal       Goods Disposal Voucher           → stock OUT (write-off)
  neg_adjustment Negative Stock Adjustment        → stock OUT (correction down)
  pos_adjustment Positive Stock Adjustment        → stock IN  (correction up)
  fresh_bazaar   Fresh Bazaar Receiving Voucher   → stock IN  (direct market purchase)
  ─────────────────────────────────────────────────────────────────────
*/

const VOUCHER_TYPES = [
  'cash_grv',
  'credit_grv',
  'disposal',
  'neg_adjustment',
  'pos_adjustment',
  'psav',
  'nsav',
  'fresh_bazaar',
  'sales_import',
  'cash_sale',
  'credit_sale',
  'cash_sales',
  'credit_sales',
  'zeroing',
  'inventory_count',
  'inventory_closing',
];

// Direction each voucher type moves stock
const VOUCHER_DIRECTION = {
  cash_grv:       'in',
  credit_grv:     'in',
  disposal:       'out',
  neg_adjustment: 'out',
  pos_adjustment: 'in',
  psav:           'in',
  nsav:           'out',
  fresh_bazaar:   'in',
  sales_import:   'out',
  cash_sale:      'out',
  credit_sale:    'out',
  cash_sales:     'out',
  credit_sales:   'out',
  zeroing:        'out',
  inventory_count: 'in',
  inventory_closing: 'in',
};

const lineItemSchema = new mongoose.Schema(
  {
    material:         { type: mongoose.Schema.Types.ObjectId, ref: 'RawMaterial', required: true },
    articleCode:      { type: String, trim: true, default: '' },
    articleName:      { type: String, trim: true, default: '' },
    materialCode:     { type: String, trim: true, default: '' },
    materialName:     { type: String, trim: true, default: '' },
    quantity:         { type: Number, required: true, min: 0.001 },
    uom:              { type: String, default: '' },
    unitCost:         { type: Number, default: 0 },
    discount:         { type: Number, default: 0 },
    additionalCharge: { type: Number, default: 0 },
    serialNumber:     { type: String, trim: true, default: '' },
    category:         { type: String, trim: true, default: '' },
    storeLocation:    { type: String, trim: true, default: '' },
    taxRate:          { type: Number, default: 15 },
    taxAmount:        { type: Number, default: 0 },
    subTotal:         { type: Number, default: 0 },
    sellingPrice:     { type: Number, default: 0 },
    totalCost:        { type: Number, default: 0 },
    totalRevenue:     { type: Number, default: 0 },
    systemStock:      { type: Number, default: 0 },
    physicalCount:    { type: Number, default: null },
    projectedBalance: { type: Number, default: 0 },
    reconciliationNote: { type: String, trim: true, default: '' },
    hasNote:          { type: Boolean, default: false },
    lineNote:         { type: String, trim: true, default: '' },
    // Detected stock balance & last balance after deductions audit fields
    openingBalance:   { type: Number, default: null },
    initialStock:     { type: Number, default: null },
    availableStock:   { type: Number, default: null },
    itemsSoldOut:     { type: Number, default: null },
    deductQuantity:   { type: Number, default: null },
    stockBalance:     { type: Number, default: null },
    finalStock:       { type: Number, default: null },
    remainingStock:   { type: Number, default: null },
  },
  { _id: false }
);

/*
  Approval workflow for stock transactions:
  ─────────────────────────────────────────────────────────
  pending  →  [checker password]  →  checked
  checked  →  [approver password] →  approved
  approved →  [poster password]   →  posted  (stock already applied on create)
  any      →  [admin password]    →  voided  (stock reversed)
  ─────────────────────────────────────────────────────────
  Stock is applied immediately on creation (optimistic).
  Voiding reverses stock. Approved = final authorisation.
  Posted = document is filed and locked.
*/
const trailEntrySchema = new mongoose.Schema(
  {
    action:  { type: String },
    by:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName:  { type: String },
    byRole:  { type: String },
    at:      { type: Date, default: Date.now },
    note:    { type: String, default: '' },
  },
  { _id: false }
);

const stockTransactionSchema = new mongoose.Schema(
  {
    voucherType: { type: String, enum: VOUCHER_TYPES, required: true },
    voucherNo:   { type: String, trim: true, default: '' },

    // Workflow status
    status: {
      type: String,
      enum: ['pending', 'checked', 'approved', 'posted', 'voided'],
      default: 'pending',
    },

    // Per-stage sign-off
    checkedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    checkedAt:  { type: Date },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    postedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    postedAt:   { type: Date },

    // Audit trail
    trail: [trailEntrySchema],

    // Legacy single-material fields kept for backward compat
    material: { type: mongoose.Schema.Types.ObjectId, ref: 'RawMaterial' },
    type:     { type: String, enum: ['in', 'out'] },
    quantity: { type: Number, min: 0 },
    unitCost: { type: Number, default: 0 },

    items: [lineItemSchema],

    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
    employeeName:  { type: String, trim: true, default: '' },
    employeeCode:  { type: String, trim: true, default: '' },
    employeePhone: { type: String, trim: true, default: '' },
    reason:    { type: String, trim: true, default: '' },
    voidReason: { type: String, trim: true, default: '' },
    voidedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    voidedAt:   { type: Date },
    reference: { type: String, trim: true, default: '' },

    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, trim: true, default: '' },
    date:  { type: Date, default: Date.now },

    // Receipt / Invoice Attachments
    attachment:  { type: String, default: '' },
    attachments: [
      {
        url:        { type: String, required: true },
        name:       { type: String, default: 'Receipt' },
        mimeType:   { type: String, default: 'image/jpeg' },
        size:       { type: Number, default: 0 },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],

    subTotal:        { type: Number, default: 0 },
    discount:        { type: Number, default: 0 },
    additionalCharge:{ type: Number, default: 0 },
    totalAmount:     { type: Number, default: 0 },
    tin:             { type: String, trim: true, default: '' },
    storeLocation:   { type: String, trim: true, default: 'Main Store' },
    consigneeUnit:   { type: String, trim: true, default: 'Main Store' },
    deviceName:      { type: String, trim: true, default: 'Web Client' },
    remark:          { type: String, trim: true, default: '' },
    purpose:         { type: String, trim: true, default: 'Standard Sale' },
    activity:        { type: String, trim: true, default: '' },
    creditTerms:     { type: String, trim: true, default: '' },
    withholdingEnabled: { type: Boolean, default: false },
    withholdingRate:    { type: Number, default: 0 },
    withholdingAmount:  { type: Number, default: 0 },
    grandTotal:         { type: Number, default: 0 },
    stockApplied:    { type: Boolean, default: false },
    customerName:    { type: String, trim: true, default: '' },
    customerPhone:   { type: String, trim: true, default: '' },
    customerAddress: { type: String, trim: true, default: '' },
    paymentType:     { type: String, enum: ['cash', 'credit'], default: 'cash' },
    paymentStatus:   { type: String, enum: ['paid', 'unpaid', 'partial'], default: 'paid' },
    amountPaid:      { type: Number, default: 0 },
    dueDate:         { type: Date, default: null },
    totalRevenue:    { type: Number, default: 0 },
    grossProfit:     { type: Number, default: 0 },
    // VAT & Fiscal Tax calculation fields
    taxRate:         { type: Number, default: 15 },
    taxableAmount:   { type: Number, default: 0 },
    vatAmount:       { type: Number, default: 0 },
    taxAmount:       { type: Number, default: 0 },
    isVatInclusive:  { type: Boolean, default: true },
    fsNo:            { type: String, trim: true, default: '' },
    fsNumber:        { type: Number, default: 0 },
    mrc:             { type: String, trim: true, default: '' },
    // Cross-module unified transaction workflow fields
    assignedRoute:   { type: String, trim: true, default: 'Default Route' },
    zeroedRef:       { type: String, trim: true, default: '' },
    isZeroed:        { type: Boolean, default: false },
    zeroedAt:        { type: Date, default: null },
    zeroedBy:        { type: String, default: null },
    zeroingReason:   { type: String, default: '' },
    salesClosingSession: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesClosing', default: null },
    collectionPayments: [
      {
        amount:        { type: Number, required: true },
        date:          { type: Date, default: Date.now },
        receivedBy:    { type: String, default: 'Cashier' },
        paymentMethod: { type: String, default: 'Cash' },
        note:          { type: String, default: '' },
        reference:     { type: String, default: '' },
        authorizedBy:  { type: String, default: '' },
        authorizedAt:  { type: Date, default: null },
      },
    ],
    paymentAuthorizedBy:   { type: String, default: '' },
    paymentAuthorizedAt:   { type: Date, default: null },
    paymentAuthorizationNote: { type: String, default: '' },
    // Recycle bin fields
    deletedAt:   { type: Date, default: null },
    deletedBy:   { type: String, default: null },
    deletedFrom: { type: String, default: 'transactions' },
  },
  { timestamps: true }
);

stockTransactionSchema.index({ date: -1 });
stockTransactionSchema.index({ createdAt: -1 });
stockTransactionSchema.index({ voucherType: 1, date: -1 });
stockTransactionSchema.index({ status: 1 });
stockTransactionSchema.index({ material: 1 });

// Virtual: human-readable label
stockTransactionSchema.virtual('voucherLabel').get(function () {
  const labels = {
    cash_grv:       'Cash Goods Receiving Voucher',
    credit_grv:     'Credit Goods Receiving Voucher',
    disposal:       'Goods Disposal',
    neg_adjustment: 'Negative Stock Adjustment Voucher',
    pos_adjustment: 'Positive Stock Adjustment Voucher',
    psav:           'Positive Stock Adjustment Voucher',
    nsav:           'Negative Stock Adjustment Voucher',
    fresh_bazaar:   'Fresh Bazaar GRV',
    sales_import:   'Sales Import',
    cash_sale:      'Cash Sale',
    credit_sale:    'Credit Sale',
  };
  return labels[this.voucherType] ?? this.voucherType;
});

stockTransactionSchema.virtual('stateLabel').get(function () {
  const states = {
    pending:  'Prepared',
    checked:  'Checked',
    approved: 'Approved',
    posted:   'Posted',
    voided:   'Voided',
  };
  return states[this.status] ?? (this.status ? this.status.charAt(0).toUpperCase() + this.status.slice(1) : 'Prepared');
});

stockTransactionSchema.set('toJSON', { virtuals: true });
stockTransactionSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('StockTransaction', stockTransactionSchema);
module.exports.VOUCHER_TYPES = VOUCHER_TYPES;
module.exports.VOUCHER_DIRECTION = VOUCHER_DIRECTION;

