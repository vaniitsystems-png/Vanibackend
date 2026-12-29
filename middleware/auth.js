const jwt = require("jsonwebtoken");

const User = require("../models/User");
const Worker = require("../models/Worker");
const Admin = require("../models/Admin");

// ============================================
// AUTHENTICATION
// ============================================

async function protect(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        status: "error",
        message: "Authentication token missing.",
      });
    }

    const token = authHeader.slice(7);

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (!decoded.id || !decoded.role) {
      return res.status(401).json({
        status: "error",
        message: "Invalid authentication token.",
      });
    }

    let account = null;

    // CUSTOMER
    if (decoded.role === "customer") {
      account = await User.findById(decoded.id);

      if (!account || account.status !== "active") {
        return res.status(401).json({
          status: "error",
          message: "Customer account is not authorized.",
        });
      }
    }

    // WORKER
    else if (decoded.role === "worker") {
      account = await Worker.findById(decoded.id);

      if (
        !account ||
        ["blocked", "rejected"].includes(account.status)
      ) {
        return res.status(401).json({
          status: "error",
          message: "Worker account is not authorized.",
        });
      }
    }

    // ADMIN
    else if (decoded.role === "admin") {
      account = await Admin.findById(decoded.id);

      if (!account) {
        return res.status(401).json({
          status: "error",
          message: "Admin account not found.",
        });
      }

      if (
        account.status &&
        account.status !== "active"
      ) {
        return res.status(401).json({
          status: "error",
          message: "Admin account is not active.",
        });
      }
    }

    else {
      return res.status(403).json({
        status: "error",
        message: "Invalid account role.",
      });
    }

    req.user = account;
    req.user.role = decoded.role;

    next();

  } catch (error) {
    console.error("Authentication Error:", error.message);

    return res.status(401).json({
      status: "error",
      message: "Invalid or expired authentication token.",
    });
  }
}

// ============================================
// ROLE AUTHORIZATION
// ============================================

function authorizeRoles(...roles) {
  return (req, res, next) => {

    if (!req.user) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized.",
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        status: "error",
        message: "Access denied.",
      });
    }

    next();
  };
}

// ============================================
// WORKER APPROVAL CHECK
// ============================================

function approvedWorker(req, res, next) {
  if (
    !req.user ||
    req.user.role !== "worker"
  ) {
    return res.status(403).json({
      status: "error",
      message: "Worker access required.",
    });
  }

  if (req.user.status !== "approved") {
    return res.status(403).json({
      status: "403",
      message: "Admin approval is required.",
    });
  }

  next();
}

module.exports = {
  protect,
  authorizeRoles,
  approvedWorker,
};
