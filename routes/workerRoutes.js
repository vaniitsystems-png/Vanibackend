const express = require("express");

const router = express.Router();

const {
  protect,
  authorizeRoles,
} = require("../middleware/auth");

const workerController = require("../controllers/workerController");
const workerOtpController = require("../controllers/workerOtpController");
const workerStatsController = require("../controllers/workerStatsController");

// ============================================
// WORKER OTP LOGIN
// ============================================

// Send Worker OTP
router.post(
  "/otp/send",
  workerOtpController.sendWorkerOTP
);

// Verify Worker OTP
router.post(
  "/otp/verify",
  workerOtpController.verifyWorkerOTP
);

// ============================================
// WORKER AUTHENTICATION
// ============================================

// Get Worker Profile
router.get(
  "/profile",
  protect,
  authorizeRoles("worker"),
  workerController.profile
);

// Get Worker Performance Statistics
router.get(
  "/stats",
  protect,
  authorizeRoles("worker"),
  workerStatsController.getWorkerStats
);

// Update Worker Profile
router.put(
  "/profile",
  protect,
  authorizeRoles("worker"),
  workerController.updateProfile
);

// ============================================
// WORKER KYC
// ============================================

router.put(
  "/kyc",
  protect,
  authorizeRoles("worker"),
  workerController.updateKYC
);

// ============================================
// WORKER AVAILABILITY
// ============================================

router.patch(
  "/availability",
  protect,
  authorizeRoles("worker"),
  workerController.availability
);

// ============================================
// WORKER SERVICES
// ============================================

// Get Available Services
router.get(
  "/services",
  protect,
  authorizeRoles("worker"),
  workerController.services
);

// Select Worker Services
router.put(
  "/services",
  protect,
  authorizeRoles("worker"),
  workerController.selectServices
);

// ============================================
// BOOKING REQUESTS
// ============================================

// Get Booking Requests
router.get(
  "/booking-requests",
  protect,
  authorizeRoles("worker"),
  workerController.getBookingRequests
);

// Get Accepted Booking Request History
router.get(
  "/request-history",
  protect,
  authorizeRoles("worker"),
  workerController.getRequestHistory
);

// Accept Booking Request
router.post(
  "/booking-requests/:requestId/accept",
  protect,
  authorizeRoles("worker"),
  workerController.acceptBookingRequest
);

// Reject Booking Request
router.post(
  "/booking-requests/:requestId/reject",
  protect,
  authorizeRoles("worker"),
  workerController.rejectBookingRequest
);

// ============================================
// WORKER COMPLETED JOBS
// ============================================

router.get(
  "/completed-jobs",
  protect,
  authorizeRoles("worker"),
  workerController.getCompletedJobs
);

// ============================================
// WORKER PAYMENT UPDATE
// ============================================

router.patch(
  "/bookings/:bookingId/payment/paid",
  protect,
  authorizeRoles("worker"),
  workerController.markBookingPaymentPaid
);

// ============================================
// ASSIGNED BOOKING
// ============================================

router.get(
  "/assigned-booking",
  protect,
  authorizeRoles("worker"),
  workerController.getAssignedBooking
);

// ============================================
// BOOKING STATUS
// ============================================

router.patch(
  "/bookings/:bookingId/status",
  protect,
  authorizeRoles("worker"),
  workerController.updateBookingStatus
);

// ============================================
// WORKER LOCATION
// ============================================

router.patch(
  "/location",
  protect,
  authorizeRoles("worker"),
  workerController.updateLocation
);

// ============================================
// NEARBY WORKERS FOR CUSTOMER
// ============================================

router.post(
  "/nearby",
  protect,
  authorizeRoles("customer"),
  workerController.getNearbyWorkersForCustomer
);

// ============================================
// EXPORT ROUTER
// ============================================

module.exports = router;
