const express = require("express");
const router = express.Router();

const {
  protect,
  authorizeRoles,
} = require("../middleware/auth");

const walletController = require("../controllers/walletController");

// ============================================
// CUSTOMER WALLET
// ============================================

router.get(
  "/me",
  protect,
  walletController.getMyWallet
);

// ============================================
// CUSTOMER PAYMENT REQUEST
// ============================================

router.post(
  "/payments",
  protect,
  walletController.submitPayment
);

router.get(
  "/payments/me",
  protect,
  walletController.getMyPayments
);

// ============================================
// ADMIN WALLET
// ============================================

router.post(
  "/admin/credit",
  protect,
  authorizeRoles("admin"),
  walletController.creditReward
);

router.get(
  "/admin/payments",
  protect,
  authorizeRoles("admin"),
  walletController.getPendingPayments
);

router.post(
  "/admin/payments/:id/approve",
  protect,
  authorizeRoles("admin"),
  walletController.approvePayment
);

module.exports = router;