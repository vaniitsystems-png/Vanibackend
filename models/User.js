const mongoose = require("mongoose");

// ============================================
// ADDRESS SCHEMA
// ============================================

const addressSchema = new mongoose.Schema(
  {
    houseNo: {
      type: String,
      default: "",
      trim: true,
    },

    landmark: {
      type: String,
      default: "",
      trim: true,
    },

    street: {
      type: String,
      default: "",
      trim: true,
    },

    city: {
      type: String,
      default: "",
      trim: true,
    },

    state: {
      type: String,
      default: "",
      trim: true,
    },

    pincode: {
      type: String,
      default: "",
      trim: true,
    },

    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  {
    _id: true,
  }
);

// ============================================
// REFRESH TOKEN SCHEMA
// ============================================

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
    },

    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: false,
  }
);

// ============================================
// USER SCHEMA
// ============================================

const userSchema = new mongoose.Schema(
  {
    // ============================================
    // BASIC INFORMATION
    // ============================================

    name: {
      type: String,
      trim: true,
      default: "",
    },

    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: undefined,
    },

    phone: {
      type: String,
      required: true,
      trim: true,
    },

    // ============================================
    // PASSWORD (OPTIONAL FOR OTP LOGIN)
    // ============================================

    passwordHash: {
      type: String,
      default: undefined,
      select: false,
    },

    // ============================================
    // REFRESH TOKENS
    // ============================================

    refreshTokens: {
      type: [refreshTokenSchema],
      default: [],
    },

    // ============================================
    // PASSWORD RESET (LEGACY SUPPORT)
    // ============================================

    passwordResetToken: {
      type: String,
      default: undefined,
    },

    passwordResetExpires: {
      type: Date,
      default: undefined,
    },

    // ============================================
    // USER ROLE
    // ============================================

    role: {
      type: String,
      enum: ["customer", "admin"],
      default: "customer",
    },

    // ============================================
    // ACCOUNT STATUS
    // ============================================

    status: {
      type: String,
      enum: ["active", "blocked"],
      default: "active",
    },

    // ============================================
    // CUSTOMER ADDRESSES
    // ============================================

    addresses: {
      type: [addressSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// ============================================
// DATABASE INDEXES
// ============================================

// Phone number unique across User collection.
userSchema.index(
  { phone: 1 },
  {
    unique: true,
  }
);

// Optional unique email.
userSchema.index(
  { email: 1 },
  {
    unique: true,
    sparse: true,
  }
);

// ============================================
// EXPORT MODEL SAFELY
// ============================================

module.exports =
  mongoose.models.User ||
  mongoose.model("User", userSchema);
