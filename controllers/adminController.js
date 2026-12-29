const adminService = require("../services/adminService");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Admin = require("../models/Admin");

// =====================================================
// ADMIN REGISTER
// =====================================================

async function registerAdmin(req, res, next) {
  try {
    const { name, email, phone, password, adminKey } = req.body;

    if (!name || !email || !phone || !password || !adminKey) {
      return res.status(400).json({
        status: "error",
        message:
          "All fields are required (name, email, phone, password, adminKey)",
      });
    }

    if (adminKey !== process.env.ADMIN_REGISTRATION_KEY) {
      return res.status(403).json({
        status: "error",
        message: "Invalid Admin Registration Key",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const existing = await Admin.findOne({
      email: normalizedEmail,
    });

    if (existing) {
      return res.status(409).json({
        status: "error",
        message: "Admin with this email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(
      password,
      Number(process.env.BCRYPT_ROUNDS) || 12
    );

    const admin = await Admin.create({
      name: String(name).trim(),
      email: normalizedEmail,
      phone: String(phone).trim(),
      passwordHash: hashedPassword,
      role: "admin",
      status: "active",
    });

    const safeAdmin = admin.toObject();
    delete safeAdmin.passwordHash;

    return res.status(201).json({
      status: "success",
      message: "Admin registered successfully",
      data: {
        admin: safeAdmin,
      },
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        status: "error",
        message: "Admin with this email or phone already exists.",
      });
    }

    next(err);
  }
}

// =====================================================
// ADMIN LOGIN
// =====================================================

async function loginAdmin(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: "error",
        message: "Email and password are required",
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const admin = await Admin.findOne({
      email: normalizedEmail,
    }).select("+passwordHash");

    if (!admin) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password",
      });
    }

    if (admin.status !== "active") {
      return res.status(403).json({
        status: "error",
        message: "Admin account is blocked",
      });
    }

    if (!admin.passwordHash) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password",
      });
    }

    const isMatch = await bcrypt.compare(
      password,
      admin.passwordHash
    );

    if (!isMatch) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      {
        id: admin._id.toString(),
        role: "admin",
      },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES_IN || "7d",
      }
    );

    const safeAdmin = admin.toObject();
    delete safeAdmin.passwordHash;

    return res.json({
      status: "success",
      message: "Admin logged in successfully",
      data: {
        token,
        admin: safeAdmin,
      },
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// DASHBOARD
// =====================================================

async function dashboard(req, res, next) {
  try {
    const data = await adminService.getDashboardStats();

    return res.json({
      status: "success",
      data,
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// USERS
// =====================================================

async function listUsers(req, res, next) {
  try {
    const users = await adminService.listUsers();

    return res.json({
      status: "success",
      data: users,
    });
  } catch (err) {
    next(err);
  }
}

async function updateUserStatus(req, res, next) {
  try {
    const user = await adminService.updateUserStatus(
      req.params.id,
      req.body.status
    );

    return res.json({
      status: "success",
      data: {
        user,
      },
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// WORKERS
// =====================================================

async function listWorkers(req, res, next) {
  try {
    const workers = await adminService.listWorkers();

    return res.json({
      status: "success",
      data: workers,
    });
  } catch (err) {
    next(err);
  }
}

async function updateWorkerStatus(req, res, next) {
  try {
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({
        status: "error",
        message: "Worker status is required.",
      });
    }

    const worker = await adminService.updateWorkerStatus(
      req.params.id,
      status
    );

    return res.json({
      status: "success",
      message: `Worker status updated to ${status}.`,
      data: worker,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: "error",
        message: err.message,
      });
    }

    next(err);
  }
}

// =====================================================
// REQUESTS
// =====================================================

async function listRequests(req, res, next) {
  try {
    const requests = await adminService.listRequests();

    return res.json({
      status: "success",
      data: requests,
    });
  } catch (err) {
    next(err);
  }
}

async function updateRequestStatus(req, res, next) {
  try {
    const request = await adminService.updateRequestStatus(
      req.params.id,
      req.body.status
    );

    if (!request) {
      return res.status(404).json({
        status: "error",
        message: "Request not found.",
      });
    }

    return res.json({
      status: "success",
      data: request,
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// CONTENT
// =====================================================

async function getContent(req, res, next) {
  try {
    const content = await adminService.getContent();

    return res.json({
      status: "success",
      data: content,
    });
  } catch (err) {
    next(err);
  }
}

async function updateContent(req, res, next) {
  try {
    const updated = await adminService.updateContent(req.body);

    return res.json({
      status: "success",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// CATALOG
// =====================================================

async function listCatalog(req, res, next) {
  try {
    const catalog = await adminService.listCatalog();

    return res.json({
      status: "success",
      data: catalog,
    });
  } catch (err) {
    next(err);
  }
}

async function createCatalog(req, res, next) {
  try {
    const product = await adminService.createCatalogProduct(req.body);

    return res.status(201).json({
      status: "success",
      data: product,
    });
  } catch (err) {
    next(err);
  }
}

async function updateCatalog(req, res, next) {
  try {
    const product = await adminService.updateCatalogProduct(
      req.params.id,
      req.body
    );

    return res.json({
      status: "success",
      data: product,
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// BOOKING MONITORING
// =====================================================

async function getBookingWithWorkerDetails(req, res, next) {
  try {
    const Booking = require("../models/Booking");
    const BookingRequest = require("../models/BookingRequest");
    const Worker = require("../models/Worker");

    const { bookingId } = req.params;

    const booking = await Booking.findById(bookingId)
      .populate("userId")
      .populate("workerId")
      .populate("products.productId");

    if (!booking) {
      return res.status(404).json({
        status: "error",
        message: "Booking not found",
      });
    }

    const bookingRequests = await BookingRequest.find({
      bookingId,
    })
      .populate("workerId")
      .sort({ createdAt: -1 });

    const workerDetails = booking.workerId
      ? await Worker.findById(booking.workerId).select("-passwordHash").lean()
      : null;

    return res.json({
      status: "success",
      data: {
        booking,
        workerDetails,
        bookingRequests,
        totalRequests: bookingRequests.length,
        acceptedRequests: bookingRequests.filter(
          (r) => r.status === "ACCEPTED"
        ).length,
        rejectedRequests: bookingRequests.filter(
          (r) => r.status === "REJECTED"
        ).length,
        pendingRequests: bookingRequests.filter(
          (r) => r.status === "PENDING" || r.status === "SENT"
        ).length,
      },
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// ALL BOOKING REQUESTS
// =====================================================

async function getAllBookingRequests(req, res, next) {
  try {
    const BookingRequest = require("../models/BookingRequest");

    const requests = await BookingRequest.find()
      .populate("bookingId")
      .populate({
        path: "workerId",
        select: "-passwordHash",
      })
      .populate("userId")
      .populate("serviceId")
      .sort({ createdAt: -1 });

    return res.json({
      status: "success",
      data: requests,
    });
  } catch (err) {
    next(err);
  }
}

// =====================================================
// EXPORT
// =====================================================

module.exports = {
  registerAdmin,
  loginAdmin,
  dashboard,
  listUsers,
  updateUserStatus,
  listWorkers,
  updateWorkerStatus,
  listRequests,
  updateRequestStatus,
  getContent,
  updateContent,
  listCatalog,
  createCatalog,
  updateCatalog,
  getBookingWithWorkerDetails,
  getAllBookingRequests,
};
