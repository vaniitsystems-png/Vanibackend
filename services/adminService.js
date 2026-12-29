const Product = require("../models/Product");
const User = require("../models/User");
const storage = require("../utils/storage");
const Worker = require("../models/Worker");

/**
 * Service: adminService
 * Purpose: Admin dashboard and MongoDB data management.
 */

// =====================================================
// WORKER PROFILE COMPLETION CHECK
// =====================================================

function isWorkerProfileComplete(worker) {
  if (!worker) return false;

  const hasText = (value) =>
    typeof value === "string" && value.trim().length > 0;

  return (
    hasText(worker.name) &&
    hasText(worker.phone) &&
    hasText(worker.address) &&
    hasText(worker.city) &&
    hasText(worker.state) &&
    hasText(worker.pincode) &&
    Number.isFinite(Number(worker.experience)) &&
    Number(worker.experience) >= 0 &&
    Array.isArray(worker.serviceCategory) &&
    worker.serviceCategory.length > 0 &&
    hasText(worker.kycDocuments?.aadhaar) &&
    hasText(worker.kycDocuments?.pan)
  );
}

// =====================================================
// DASHBOARD STATS
// =====================================================

async function getDashboardStats() {
  const totalUsers = await User.countDocuments({});
  const activeUsers = await User.countDocuments({ status: "active" });
  const blockedUsers = await User.countDocuments({ status: "blocked" });
  const totalProducts = await Product.countDocuments({});

  const bookings = await storage.getAllBookings();
  const requests = await storage.getAllRequests();

  return {
    totalUsers,
    activeUsers,
    blockedUsers,
    totalProducts,
    pendingRequests: requests.filter(
      (request) =>
        String(request.status).toLowerCase() === "pending"
    ).length,
    totalBookings: bookings.length,
  };
}

// =====================================================
// LIST USERS
// =====================================================

async function listUsers() {
  return User.find({}).select("-passwordHash");
}

// =====================================================
// UPDATE USER STATUS
// =====================================================

async function updateUserStatus(userId, status) {
  if (!["active", "blocked"].includes(status)) {
    throw {
      statusCode: 400,
      message: "Invalid user status.",
    };
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { status } },
    {
      new: true,
      runValidators: true,
    }
  ).select("-passwordHash");

  if (!user) {
    throw {
      statusCode: 404,
      message: "User not found.",
    };
  }

  return user;
}

// =====================================================
// LIST WORKERS
// =====================================================

async function listWorkers() {
  return Worker.find({})
    .select("-passwordHash")
    .sort({ createdAt: -1 });
}

// =====================================================
// UPDATE WORKER STATUS
// =====================================================

async function updateWorkerStatus(workerId, status) {
  const allowedStatuses = [
    "pending",
    "approved",
    "rejected",
    "blocked",
  ];

  if (!allowedStatuses.includes(status)) {
    throw {
      statusCode: 400,
      message: "Invalid worker status.",
    };
  }

  const worker = await Worker.findById(workerId);

  if (!worker) {
    throw {
      statusCode: 404,
      message: "Worker not found.",
    };
  }

  // Approval requires complete worker profile and KYC.
  if (status === "approved") {
    if (!isWorkerProfileComplete(worker)) {
      throw {
        statusCode: 400,
        message:
          "Worker cannot be approved. Profile, services and required KYC documents must be completed first.",
      };
    }
  }

  worker.status = status;

  // Any status other than approved must stay offline.
  if (status !== "approved") {
    worker.availabilityStatus = "OFF";
  }

  await worker.save();

  return Worker.findById(worker._id).select("-passwordHash");
}

// =====================================================
// LIST REQUESTS
// =====================================================

async function listRequests() {
  return storage.getAllRequests();
}

// =====================================================
// UPDATE REQUEST STATUS
// =====================================================

async function updateRequestStatus(requestId, status) {
  return storage.updateRequestStatus(requestId, status);
}

// =====================================================
// GET CONTENT
// =====================================================

async function getContent() {
  return storage.getContentConfig();
}

// =====================================================
// UPDATE CONTENT
// =====================================================

async function updateContent(payload) {
  return storage.updateContentConfig(payload);
}

// =====================================================
// PRODUCT CATALOG
// =====================================================

async function listCatalog() {
  return Product.find({}).sort({ createdAt: -1 });
}

// =====================================================
// CREATE PRODUCT
// =====================================================

async function createCatalogProduct(payload) {
  return Product.create(payload);
}

// =====================================================
// UPDATE PRODUCT
// =====================================================

async function updateCatalogProduct(productId, payload) {
  const product = await Product.findByIdAndUpdate(
    productId,
    payload,
    {
      new: true,
      runValidators: true,
    }
  );

  if (!product) {
    throw {
      statusCode: 404,
      message: "Product not found.",
    };
  }

  return product;
}

// =====================================================
// EXPORT
// =====================================================

module.exports = {
  getDashboardStats,
  listUsers,
  updateUserStatus,
  listWorkers,
  updateWorkerStatus,
  listRequests,
  updateRequestStatus,
  getContent,
  updateContent,
  listCatalog,
  createCatalogProduct,
  updateCatalogProduct,
  isWorkerProfileComplete,
};
