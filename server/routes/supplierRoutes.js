const express = require('express');
const router = express.Router();
const {
  getSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  deleteSupplier,
  bulkDeleteSuppliers,
  restoreSupplier,
  permanentDeleteSupplier,
} = require('../controllers/supplierController');
const { protect, authorize, authorizePermission, authorizeAnyPermission } = require('../middleware/authMiddleware');

const canReadSuppliers = authorizeAnyPermission([['suppliers', 'view'], ['purchases', 'view'], ['stockMovements', 'view'], ['recordGoods']]);

router.use(protect);
router.delete('/bulk',          authorizePermission('suppliers', 'delete'), bulkDeleteSuppliers);
router.post('/:id/restore',     authorize('developer'), restoreSupplier);
router.delete('/:id/permanent', authorize('admin'), permanentDeleteSupplier);
router.get('/', canReadSuppliers, getSuppliers);
router.get('/:id', canReadSuppliers, getSupplierById);
router.post('/', authorizePermission('suppliers', 'create'), createSupplier);
router.put('/:id', authorizePermission('suppliers', 'edit'), updateSupplier);
router.delete('/:id', authorizePermission('suppliers', 'delete'), deleteSupplier);

module.exports = router;
