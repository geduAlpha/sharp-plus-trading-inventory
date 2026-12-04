const express = require('express');
const router = express.Router();
const {
  getSettings,
  updateSettings,
  applyProductPriceAdjustment,
  getPublicCompanyProfile,
  streamCompanySettings,
} = require('../controllers/settingController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Public route for landing, login, and registration branding
router.get('/public', getPublicCompanyProfile);

// Real-time SSE settings sync stream for company users
router.get('/stream', streamCompanySettings);

router.route('/')
  .get(protect, getSettings)
  .put(protect, authorize('admin'), updateSettings);

router.put('/company-profile', protect, authorize('admin'), updateSettings);
router.post('/apply-product-price-adjustment', protect, authorize('admin'), applyProductPriceAdjustment);

module.exports = router;
