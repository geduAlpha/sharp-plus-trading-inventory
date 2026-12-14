const mongoose = require('mongoose');

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    tradeName: { type: String, trim: true, default: '' },
    systemEmail: { type: String, trim: true, lowercase: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: 'Addis Ababa' },
    country: { type: String, trim: true, default: 'Ethiopia' },
    tinNumber: { type: String, trim: true, default: '', index: true },
    vatNumber: { type: String, trim: true, default: '' },
    currency: { type: String, trim: true, default: 'ETB' },
    currencySymbol: { type: String, trim: true, default: 'ETB' },
    taxRate: { type: Number, default: 15 },
    logo: { type: String, default: '' },
    notes: { type: String, default: '' },

    // Primary Company Owner
    ownerName: { type: String, required: true, trim: true },
    ownerEmail: { type: String, required: true, trim: true, lowercase: true },
    ownerPhone: { type: String, trim: true, default: '' },
    ownerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Provisioned Customer External API Key Reference
    apiKeyId: { type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', default: null },
    apiKeyPrefix: { type: String, trim: true, default: '' },
    registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Access Control governed by System Developer
    accessGranted: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['active', 'suspended', 'pending'],
      default: 'active',
    },
    accessNotes: { type: String, default: 'Full system access granted by System Developer' },
    licenseType: {
      type: String,
      enum: ['free_trial', 'paid', 'unlimited'],
      default: 'paid',
    },
    trialDays: { type: Number, default: 5 },
    trialStartedAt: { type: Date, default: null },
    trialExpiresAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    licenseBillNo: { type: String, default: '' },
    licenseVerificationCode: { type: String, default: '' },
    licensePendingExtensionDays: { type: Number, default: 0 },
    licensePendingPlan: { type: String, default: '' },
    licensePaymentHistory: [
      {
        billNo: { type: String, default: '' },
        planLabel: { type: String, default: '' },
        licenseType: { type: String, default: 'paid' },
        extensionDays: { type: Number, default: 30 },
        amount: { type: Number, default: 0 },
        paymentMethod: { type: String, default: '' },
        paymentReference: { type: String, default: '' },
        verificationCode: { type: String, default: '' },
        status: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
        requestedBy: { type: String, default: '' },
        verifiedBy: { type: String, default: '' },
        previousExpiresAt: { type: Date, default: null },
        newExpiresAt: { type: Date, default: null },
        createdAt: { type: Date, default: Date.now },
        verifiedAt: { type: Date, default: null },
      },
    ],
    maxUsers: { type: Number, default: 50 },
    allowedModules: {
      type: Object,
      default: {
        items: true,
        products: true,
        cashSales: true,
        creditSales: true,
        customers: true,
        suppliers: true,
        purchases: true,
        stockMovements: true,
        stockRequests: true,
        consumption: true,
        reports: true,
        analytics: true,
      },
    },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Company', companySchema);
