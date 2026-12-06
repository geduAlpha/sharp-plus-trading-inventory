const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const {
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
  getExternalStockBalance,
  getExternalTransactions,
  getExternalSalesAudit,
  getExternalStockLedger,
  getExternalDailySummary,
} = require('../controllers/erpIntegrationController');

router.use(protect);
router.use(authorize('admin', 'developer'));

router.get('/overview', getIntegrationOverview);

// API Keys
router.route('/api-keys')
  .get(getApiKeys)
  .post(createApiKey);
router.route('/api-keys/:id')
  .patch(updateApiKey)
  .put(updateApiKey)
  .delete(deleteApiKey);

// Outbound Webhooks
router.route('/webhooks')
  .get(getWebhooks)
  .post(createWebhook);
router.route('/webhooks/:id')
  .patch(updateWebhook)
  .put(updateWebhook)
  .delete(deleteWebhook);
router.post('/webhooks/:id/test', testWebhook);

// Remote ERP Connections & Cross-Check Sync
router.route('/remote-erp')
  .get(getRemoteConnections)
  .post(createRemoteConnection);
router.post('/remote-erp/fetch-from-settings', fetchFromSettingsConfig);
router.route('/remote-erp/:id')
  .patch(updateRemoteConnection)
  .put(updateRemoteConnection)
  .delete(deleteRemoteConnection);
router.post('/remote-erp/:id/test', testRemoteConnection);
router.post('/remote-erp/:id/reconcile', reconcileRemoteErp);
router.post('/remote-erp/:id/push', pushSnapshotToRemoteErp);
router.post('/remote-erp/:id/fetch', fetchRemoteErpData);

// Integration Logs
router.get('/logs', getIntegrationLogs);
router.delete('/logs', authorize('admin', 'developer'), clearIntegrationLogs);

// Built-in UI Preview endpoints (for the interactive API Explorer inside the ERP UI)
router.get('/preview/stock-balance', getExternalStockBalance);
router.get('/preview/transactions', getExternalTransactions);
router.get('/preview/sales-audit', getExternalSalesAudit);
router.get('/preview/stock-ledger', getExternalStockLedger);
router.get('/preview/daily-summary', getExternalDailySummary);

module.exports = router;
