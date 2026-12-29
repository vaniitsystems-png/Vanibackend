const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const User = require("../models/User");

const {
  sendCustomerOTP,
  verifyCustomerOTP,
} = require("./otpAuthController");

// ============================================
// GENERATE TOKEN
// ============================================

function generateToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return jwt.sign(
    {
      id: user._id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    }
  );
}

// ============================================
// SANITIZE USER
// ============================================

function sanitizeUser(user) {
  return {
    id: user._id,
    name: user.name || "",
    email: user.email || "",
    phone: user.phone,
    role: user.role,
    status: user.status,
    addresses: user.addresses || [],
  };
}

// ============================================
// CUSTOMER OTP SEND
// POST /api/auth/otp/send
// ============================================

exports.sendOTP = sendCustomerOTP;

// ============================================
// CUSTOMER OTP VERIFY
// POST /api/auth/otp/verify
// ============================================

exports.verifyOTP = verifyCustomerOTP;

// ============================================
// GET CURRENT USER
// GET /api/auth/me
// ============================================

exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.status(200).json({
      success: true,
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("Get Profile Error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch profile.",
    });
  }
};

// ============================================
// UPDATE CUSTOMER PROFILE
// PUT /api/auth/profile
// ============================================

exports.updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const { name, email, phone, addresses } = req.body;

    if (name !== undefined) {
      user.name = String(name).trim();
    }

    if (email !== undefined) {
      const normalizedEmail = String(email).trim().toLowerCase();

      if (normalizedEmail) {
        const existingEmail = await User.findOne({
          email: normalizedEmail,
          _id: { $ne: user._id },
        });

        if (existingEmail) {
          return res.status(409).json({
            success: false,
            message: "Email is already registered.",
          });
        }

        user.email = normalizedEmail;
      } else {
        user.email = undefined;
      }
    }

    // Phone changes must use a separate OTP verification flow.
    if (
      phone !== undefined &&
      String(phone).trim() !== user.phone
    ) {
      return res.status(400).json({
        success: false,
        message: "Phone number change requires OTP verification.",
      });
    }

    if (addresses !== undefined) {
      if (!Array.isArray(addresses)) {
        return res.status(400).json({
          success: false,
          message: "Addresses must be an array.",
        });
      }

      user.addresses = addresses;
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("Update Profile Error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to update profile.",
    });
  }
};

// ============================================
// REFRESH TOKEN
// POST /api/auth/refresh
// ============================================

exports.refresh = async (req, res) => {
  try {
    const refreshToken = req.body.refreshToken;

    if (!refreshToken) {
      return res.status(400).json({
        success: false,
        message: "Refresh token is required.",
      });
    }

    let decoded;

    try {
      decoded = jwt.verify(
        refreshToken,
        process.env.JWT_SECRET
      );
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired refresh token.",
      });
    }

    if (decoded.role !== "customer") {
      return res.status(403).json({
        success: false,
        message: "Invalid customer refresh token.",
      });
    }

    const user = await User.findById(decoded.id);

    if (!user || user.status !== "active") {
      return res.status(401).json({
        success: false,
        message: "User is not authorized.",
      });
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("Refresh Error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to refresh token.",
    });
  }
};

// ============================================
// LOGOUT
// POST /api/auth/logout
// ============================================

exports.logout = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      message: "Logout successful.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Logout failed.",
    });
  }
};
