const express = require('express');
const router = express.Router();
const {
  getTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  bulkDeleteTransactions,
  restoreTransaction,
  permanentDeleteTransaction,
  getVoucherSummary,
  getNextVoucherNo,
  getReconciliationSummary,
  advanceTransaction,
  checkSalesStock,
  importSales,
  getSalesImports,
  getSalesImportById,
  recordSalePayment,
  updateTransactionAttachments,
} = require('../controllers/transactionController');
const { protect, authorize, authorizePermission, authorizeAnyPermission } = require('../middleware/authMiddleware');
const { checkModuleEnabled } = require('../middleware/moduleGateMiddleware');

router.use(protect);

const canViewVouchers = authorizeAnyPermission([['stockMovements', 'view'], ['stockMovements', 'create'], ['purchases', 'view'], ['recordGoods'], ['cashSales', 'view'], ['creditSales', 'view']]);
const canCreateVouchers = authorizeAnyPermission([['stockMovements', 'create'], ['purchases', 'create'], ['recordGoods'], ['cashSales', 'create'], ['creditSales', 'create']]);
const canEditVouchers = authorizeAnyPermission([['stockMovements', 'edit'], ['purchases', 'edit'], ['recordGoods'], ['cashSales', 'edit'], ['creditSales', 'edit']]);

router.get('/next-voucher-no', canViewVouchers, getNextVoucherNo);
router.get('/reconciliation', canViewVouchers, getReconciliationSummary);
router.get('/summary', canViewVouchers, getVoucherSummary);
router.get('/sales-imports', checkModuleEnabled('salesMarketing'), canViewVouchers, getSalesImports);
router.get('/sales-imports/:id', checkModuleEnabled('salesMarketing'), canViewVouchers, getSalesImportById);
router.get('/', canViewVouchers, getTransactions);
router.post('/', canCreateVouchers, createTransaction);
router.post('/check-sales-stock', checkModuleEnabled('salesMarketing'), authorizePermission('stockMovements', 'view'), checkSalesStock);
router.post('/import-sales', checkModuleEnabled('salesMarketing'), authorizePermission('stockMovements', 'create'), importSales);
router.post('/parse-image-sales', checkModuleEnabled('salesMarketing'), authorizePermission('stockMovements', 'create'), require('../controllers/transactionController').parseImageSales);
router.delete('/bulk', authorizePermission('voidTransactions'), bulkDeleteTransactions);
router.put('/:id/payment', checkModuleEnabled('salesMarketing'), authorizePermission('stockMovements', 'edit'), recordSalePayment);
router.put('/:id/attachments', canViewVouchers, updateTransactionAttachments);
router.put('/:id', canEditVouchers, updateTransaction);
router.post('/:id/advance', advanceTransaction);
router.post('/:id/restore', authorize('developer'), restoreTransaction);
router.delete('/:id/permanent', authorizePermission('voidTransactions'), permanentDeleteTransaction);
router.delete('/:id', authorizePermission('voidTransactions'), deleteTransaction);

module.exports = router;

