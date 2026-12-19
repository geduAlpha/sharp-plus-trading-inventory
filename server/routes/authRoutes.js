const express = require('express');
const router = express.Router();
const {
  registerUser,
  registerCompany,
  loginUser,
  getMe,
  verifyPassword,
  updateProfile,
  updatePassword,
  requestOtp,
  verifyOtp,
  verifyCompanyTin,
} = require('../controllers/authController');
const { protect, authorize, authorizePermission } = require('../middleware/authMiddleware');

router.post('/register-company', registerCompany);
router.post('/login', loginUser);
router.post('/verify-tin',  verifyCompanyTin); // Step 1: verify company by TIN
router.post('/request-otp', requestOtp);       // Step 2: send OTP
router.post('/verify-otp',  verifyOtp);        // Step 2b: verify OTP → get otpToken
router.post('/register', protect, authorizePermission('manageAccounts'), registerUser);
router.get('/me', protect, getMe);
router.post('/verify-password', protect, verifyPassword);
router.put('/profile', protect, updateProfile);
router.put('/password', protect, updatePassword);

module.exports = router;
