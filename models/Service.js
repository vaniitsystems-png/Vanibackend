const mongoose = require("mongoose");

const serviceSchema = new mongoose.Schema(
  {
    // ========== SUB CATEGORY (Home Screen + Book Service pe dikhega) ==========
    name: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    // ========== MAIN CATEGORY (Booking page pe dikhega) ==========
    category: {
      type: String,
      required: true,
      enum: [
        "Man",
        "Woman",
        "Plumber",
        "AC Repair",
        "Electrician",
        "Cleaning",
        "Other",
      ],
      trim: true,
    },

    price: {
      type: Number,
      default: 0,
      min: 0,
    },

    image: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },

    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Index for faster category filtering
serviceSchema.index({ category: 1, status: 1 });

module.exports =
  mongoose.models.Service || mongoose.model("Service", serviceSchema);