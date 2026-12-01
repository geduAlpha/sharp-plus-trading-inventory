const mongoose = require('mongoose');

const apiKeySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    keyPrefix: { type: String, required: true, trim: true },
    keyHash: { type: String, required: true, unique: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null },
    companyName: { type: String, trim: true, default: '' },
    tinNumber: { type: String, trim: true, default: '', index: true },
    scopes: {
      type: [String],
      default: [
        'read:stock_balance',
        'read:transactions',
        'read:sales_audit',
        'read:reports',
      ],
    },
    allowedIps: {
      type: [String],
      default: [],
    },
    rateLimitPerMinute: {
      type: Number,
      default: 120,
      min: 10,
      max: 5000,
    },
    isActive: { type: Boolean, default: true },
    expiresAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
    lastUsedIp: { type: String, default: '' },
    requestCount: { type: Number, default: 0 },
    notes: { type: String, default: '', trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdByName: { type: String, default: 'Admin' },
  },
  { timestamps: true }
);

const webhookEndpointSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    secret: { type: String, required: true },
    events: {
      type: [String],
      default: [
        'stock.updated',
        'transaction.created',
        'transaction.approved',
        'transaction.voided',
        'sales.recorded',
        'sales.closing',
        'audit.zeroing',
      ],
    },
    customHeaders: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isActive: { type: Boolean, default: true },
    lastDeliveredAt: { type: Date, default: null },
    lastStatusCode: { type: Number, default: null },
    lastError: { type: String, default: '' },
    successCount: { type: Number, default: 0 },
    failureCount: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

const remoteErpConnectionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    erpType: {
      type: String,
      enum: ['generic_rest', 'odoo', 'sap', 'erpnext', 'dynamics365', 'sage', 'custom'],
      default: 'generic_rest',
    },
    baseUrl: { type: String, required: true, trim: true },
    authType: {
      type: String,
      enum: ['api_key', 'bearer', 'basic', 'custom_header', 'none'],
      default: 'api_key',
    },
    authHeaderName: { type: String, default: 'X-API-Key', trim: true },
    authCredentials: { type: String, default: '' },
    endpoints: {
      healthPath: { type: String, default: '/ping' },
      stockBalancePath: { type: String, default: '/stock-balance' },
      transactionsPath: { type: String, default: '/transactions' },
      salesAuditPath: { type: String, default: '/sales-audit' },
      pushPath: { type: String, default: '/sync/receive' },
    },
    isActive: { type: Boolean, default: true },
    lastSyncAt: { type: Date, default: null },
    lastSyncStatus: {
      type: String,
      enum: ['never', 'success', 'partial', 'failed'],
      default: 'never',
    },
    lastSyncMessage: { type: String, default: '' },
    lastSyncSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

const integrationLogSchema = new mongoose.Schema(
  {
    direction: {
      type: String,
      enum: ['inbound_api', 'outbound_webhook', 'remote_sync'],
      required: true,
    },
    eventOrEndpoint: { type: String, required: true },
    method: { type: String, default: 'GET' },
    statusCode: { type: Number, default: 200 },
    success: { type: Boolean, default: true },
    sourceIp: { type: String, default: '' },
    apiKeyId: { type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', default: null },
    apiKeyName: { type: String, default: '' },
    connectionName: { type: String, default: '' },
    durationMs: { type: Number, default: 0 },
    recordsCount: { type: Number, default: 0 },
    message: { type: String, default: '' },
    payloadPreview: { type: String, default: '' },
  },
  { timestamps: true }
);

integrationLogSchema.index({ createdAt: -1 });
integrationLogSchema.index({ direction: 1, createdAt: -1 });

const ApiKey = mongoose.model('ApiKey', apiKeySchema);
const WebhookEndpoint = mongoose.model('WebhookEndpoint', webhookEndpointSchema);
const RemoteErpConnection = mongoose.model('RemoteErpConnection', remoteErpConnectionSchema);
const IntegrationLog = mongoose.model('IntegrationLog', integrationLogSchema);

module.exports = {
  ApiKey,
  WebhookEndpoint,
  RemoteErpConnection,
  IntegrationLog,
};
