const express = require("express");

const {
  protect,
  authorizeRoles,
} = require("../middleware/auth");

const authController = require("../controllers/authController");
const otpAuthController = require("../controllers/otpAuthController");

const router = express.Router();

// ============================================
// CUSTOMER OTP LOGIN
// ============================================

// Send Customer OTP
router.post(
  "/otp/send",
  otpAuthController.sendCustomerOTP
);

// Verify Customer OTP
router.post(
  "/otp/verify",
  otpAuthController.verifyCustomerOTP
);

// ============================================
// CUSTOMER AUTHENTICATED ROUTES
// ============================================

// Refresh Token
router.post(
  "/refresh",
  authController.refresh
);

// Get Customer Profile
router.get(
  "/me",
  protect,
  authorizeRoles("customer"),
  authController.getMe
);

// Update Customer Profile
router.put(
  "/profile",
  protect,
  authorizeRoles("customer"),
  authController.updateProfile
);

// Customer Logout
router.post(
  "/logout",
  protect,
  authorizeRoles("customer"),
  authController.logout
);

module.exports = router;
