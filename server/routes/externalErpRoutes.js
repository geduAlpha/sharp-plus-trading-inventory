const express = require('express');
const router = express.Router();
const { authenticateExternalApi } = require('../middleware/apiKeyAuthMiddleware');
const {
  pingExternalApi,
  getExternalStockBalance,
  getExternalTransactions,
  getExternalSalesAudit,
  getExternalStockLedger,
  getExternalDailySummary,
  getOpenApiSpec,
  receiveExternalSync,
} = require('../controllers/erpIntegrationController');

// Public OpenAPI 3.0 Schema for easy Postman / Swagger / ERP middleware import
router.get('/openapi.json', getOpenApiSpec);

// Authenticated Remote ERP Endpoints
router.get('/ping', authenticateExternalApi(null), pingExternalApi);
router.get('/stock-balance', authenticateExternalApi('read:stock_balance'), getExternalStockBalance);
router.get('/transactions', authenticateExternalApi('read:transactions'), getExternalTransactions);
router.get('/sales-audit', authenticateExternalApi('read:sales_audit'), getExternalSalesAudit);
router.get('/reports/stock-ledger', authenticateExternalApi('read:reports'), getExternalStockLedger);
router.get('/reports/daily-summary', authenticateExternalApi('read:reports'), getExternalDailySummary);
router.post('/sync/receive', authenticateExternalApi('sync:write'), receiveExternalSync);

module.exports = router;
