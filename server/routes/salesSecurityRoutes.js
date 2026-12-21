const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const { checkModuleEnabled } = require('../middleware/moduleGateMiddleware');
const {
  getSecurityAuditReport,
  voidSecurityLogs,
  createZeroingVoucher,
  recordCreditCollection,
  updateCreditPaymentStatus,
  getCustomerCreditLedger,
} = require('../controllers/salesSecurityAuditController');

router.use(protect);
router.use(checkModuleEnabled('salesMarketing'));

router.get('/report', getSecurityAuditReport);
router.post('/logs/void', authorize('developer', 'admin'), voidSecurityLogs);
router.delete('/logs/:id', authorize('developer', 'admin'), voidSecurityLogs);
router.post('/zeroing', createZeroingVoucher);
router.post('/collect-credit', recordCreditCollection);
router.put('/collect-credit/:voucherId', updateCreditPaymentStatus);
router.get('/credit-ledger', getCustomerCreditLedger);

module.exports = router;

