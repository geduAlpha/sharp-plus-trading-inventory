const express = require('express');
const router = express.Router();
const {
  getCompanies,
  getCompanyById,
  createCompany,
  registerCompanyFromSettings,
  issueCompanyApiKey,
  lookupCompanyByTin,
  updateCompany,
  toggleCompanyAccess,
  updateCompanyLicense,
  createLicenseBill,
  verifyAndExtendLicense,
  getCompanyStaff,
  createCompanyStaff,
  updateCompanyStaff,
  deleteCompany,
} = require('../controllers/companyController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.post('/register-from-settings', protect, authorize('developer', 'admin'), registerCompanyFromSettings);
router.get('/by-tin/:tin', protect, authorize('developer', 'admin'), lookupCompanyByTin);

router.route('/')
  .get(protect, authorize('developer', 'admin'), getCompanies)
  .post(protect, authorize('developer'), createCompany);

router.route('/:id')
  .get(protect, authorize('developer', 'admin'), getCompanyById)
  .put(protect, authorize('developer', 'admin'), updateCompany)
  .delete(protect, authorize('developer', 'admin'), deleteCompany);

router.post('/:id/issue-api-key', protect, authorize('developer', 'admin'), issueCompanyApiKey);

// System Developer Access Toggle (Give Access / Deny Access)
router.put('/:id/access', protect, authorize('developer'), toggleCompanyAccess);
router.put('/:id/license', protect, authorize('developer'), updateCompanyLicense);
router.post('/:id/license-bill', protect, authorize('developer', 'admin'), createLicenseBill);
router.post('/:id/verify-license', protect, authorize('developer', 'admin'), verifyAndExtendLicense);

// Staff management under this company
router.route('/:id/staff')
  .get(protect, authorize('developer', 'admin'), getCompanyStaff)
  .post(protect, authorize('developer', 'admin'), createCompanyStaff);

router.put('/:id/staff/:userId', protect, authorize('developer', 'admin'), updateCompanyStaff);

module.exports = router;
