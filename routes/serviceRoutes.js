const express = require("express");
const router = express.Router();

const serviceController = require("../controllers/serviceController");
const { protect, authorizeRoles } = require("../middleware/auth");

// =====================================================
// PUBLIC ROUTES
// =====================================================

// Get only Main Categories (titles only)
// → Booking page ke liye
router.get("/categories", serviceController.getMainCategories);

// Get all services (optional ?category=Man)
router.get("/", serviceController.getAllServices);

// Get services grouped by Main Category
// → HomeScreen ke liye
router.get("/grouped", serviceController.getServicesByCategory);

// Get single service
router.get("/:id", serviceController.getServiceById);

// =====================================================
// ADMIN ONLY ROUTES
// =====================================================

router.post(
  "/",
  protect,
  authorizeRoles("admin"),
  serviceController.createService
);

router.put(
  "/:id",
  protect,
  authorizeRoles("admin"),
  serviceController.updateService
);

router.delete(
  "/:id",
  protect,
  authorizeRoles("admin"),
  serviceController.deleteService
);

module.exports = router;