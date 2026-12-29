const mongoose = require("mongoose");

// ============================================
// NORMALIZE INDIAN MOBILE NUMBER
// ============================================

function normalizeWorkerPhone(value) {
  if (typeof value !== "string") return value;

  let digits = value.trim().replace(/[\s()-]/g, "");

  if (/^\+91[6-9]\d{9}$/.test(digits)) {
    return digits;
  }

  if (/^91[6-9]\d{9}$/.test(digits)) {
    digits = digits.slice(2);
  } else if (/^0[6-9]\d{9}$/.test(digits)) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new Error("Valid Indian mobile number is required.");
  }

  return `+91${digits}`;
}

const workerSchema = new mongoose.Schema(
  {
    // ============================================
    // BASIC INFORMATION
    // ============================================

    name: {
      type: String,
      trim: true,
      default: "",
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      set: normalizeWorkerPhone,
      match: /^\+91[6-9]\d{9}$/,
    },

    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: undefined,
    },

    passwordHash: {
      type: String,
      default: undefined,
      select: false,
      trim: true,
    },

    // ============================================
    // PROFILE
    // ============================================

    profileImage: {
      type: String,
      default: "",
    },

    address: {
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

    // ============================================
    // SERVICES
    // ============================================

    serviceCategory: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Service",
      },
    ],

    experience: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ============================================
    // KYC DOCUMENTS
    // ============================================

    kycDocuments: {
      aadhaar: {
        type: String,
        default: "",
      },

      pan: {
        type: String,
        default: "",
      },

      certificate: {
        type: String,
        default: "",
      },
    },

    // ============================================
    // WORKER AVAILABILITY
    // ============================================

    availabilityStatus: {
      type: String,
      enum: ["ON", "OFF"],
      default: "OFF",
    },

    // ============================================
    // ADMIN APPROVAL STATUS
    // ============================================

    status: {
      type: String,
      enum: [
        "pending",
        "approved",
        "rejected",
        "blocked",
      ],
      default: "pending",
    },

    // ============================================
    // JOB STATISTICS
    // ============================================

    totalJobs: {
      type: Number,
      default: 0,
      min: 0,
    },

    completedJobs: {
      type: Number,
      default: 0,
      min: 0,
    },

    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },

    totalReviews: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ============================================
    // ROLE
    // ============================================

    role: {
      type: String,
      enum: ["worker"],
      default: "worker",
    },

    // ============================================
    // WORKER LOCATION
    // GeoJSON: [longitude, latitude]
    // ============================================

    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },

      coordinates: {
        type: [Number],
        default: [0, 0],
      },
    },
  },
  {
    timestamps: true,
  }
);

// ============================================
// INDEXES
// ============================================

// One worker per normalized mobile number.
workerSchema.index(
  { phone: 1 },
  { unique: true }
);

// Optional unique email.
workerSchema.index(
  { email: 1 },
  {
    unique: true,
    sparse: true,
  }
);

// Nearby worker search.
workerSchema.index({
  location: "2dsphere",
});

// ============================================
// EXPORT MODEL SAFELY
// ============================================

module.exports =
  mongoose.models.Worker ||
  mongoose.model("Worker", workerSchema);