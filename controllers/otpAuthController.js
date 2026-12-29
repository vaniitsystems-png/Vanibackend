
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const {
  createAndSaveOTP,
  verifyOTP,
  normalizePhone,
} = require("../services/otpService");

const {
  sendSMS,
} = require("../services/smsGatewayService");

// ============================================
// GENERATE CUSTOMER JWT
// ============================================

function generateCustomerToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return jwt.sign(
    {
      id: user._id,
      role: "customer",
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    }
  );
}

// ============================================
// SANITIZE CUSTOMER
// ============================================

function sanitizeCustomer(user) {
  return {
    id: user._id,
    name: user.name || "",
    phone: user.phone,
    email: user.email || "",
    role: user.role,
    status: user.status,
    addresses: user.addresses || [],
  };
}

// ============================================
// SEND CUSTOMER OTP
// POST /api/auth/otp/send
// ============================================

exports.sendCustomerOTP = async (req, res) => {
  try {
    if (!req.body || !req.body.phone) {
      return res.status(400).json({
        success: false,
        message: "Phone number is required.",
      });
    }

    const phone = normalizePhone(req.body.phone);

    const existingUser = await User.findOne({
      phone,
      role: "customer",
    });

    if (
      existingUser &&
      existingUser.status === "blocked"
    ) {
      return res.status(403).json({
        success: false,
        message: "Your account is blocked. Please contact support.",
      });
    }

    // Generate and save OTP.
    const result = await createAndSaveOTP(
      phone,
      "customer"
    );

    console.log("CUSTOMER OTP GENERATED:", result.phone);

    // Send OTP through Android SMS Gateway.
    const message =
      `Your Vani Systems login OTP is ${result.otp}. ` +
      "It is valid for 5 minutes. Do not share it with anyone.";

    try {
      const smsResult = await sendSMS(
        result.phone,
        message
      );

      console.log("CUSTOMER SMS GATEWAY ACCEPTED:", smsResult);

    } catch (smsError) {
      console.error(
        "CUSTOMER SMS GATEWAY ERROR:",
        smsError.message
      );

      return res.status(502).json({
        success: false,
        message: "Unable to send OTP. Please check SMS Gateway connection.",
      });
    }

    const response = {
      success: true,
      message: "OTP sent successfully.",
      phone: result.phone,
    };

    // Development only.
    if (process.env.NODE_ENV !== "production") {
      response.debugOTP = String(result.otp);
    }

    return res.status(200).json(response);

  } catch (error) {
    console.error("CUSTOMER OTP SEND ERROR:", error);

    return res.status(400).json({
      success: false,
      message: error.message || "Unable to send OTP.",
    });
  }
};

// ============================================
// VERIFY CUSTOMER OTP
// POST /api/auth/otp/verify
// ============================================

exports.verifyCustomerOTP = async (req, res) => {
  try {
    const { phone, otp } = req.body || {};

    if (!phone || !otp) {
      return res.status(400).json({
        success: false,
        message: "Phone number and OTP are required.",
      });
    }

    const normalizedPhone = normalizePhone(phone);

    // Verify OTP.
    await verifyOTP(
      normalizedPhone,
      "customer",
      String(otp).trim()
    );

    let user = await User.findOne({
      phone: normalizedPhone,
      role: "customer",
    });

    let isNewUser = false;

    // Automatically create customer on first login.
    if (!user) {
      user = await User.create({
        name: "",
        phone: normalizedPhone,
        role: "customer",
        status: "active",
        addresses: [],
      });

      isNewUser = true;
    }

    if (user.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your account is not active.",
      });
    }

    const token = generateCustomerToken(user);

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      isNewUser,
      token,
      user: sanitizeCustomer(user),
    });

  } catch (error) {
    console.error(
      "CUSTOMER OTP VERIFICATION ERROR:",
      error.message
    );

    return res.status(400).json({
      success: false,
      message: error.message || "OTP verification failed.",
    });
  }
};
