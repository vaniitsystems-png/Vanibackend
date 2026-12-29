const bookingService = require("../services/bookingService");
const { getLocationFromRequest } = require("../utils/location");
const mongoose = require("mongoose");
const Service = require("../models/Service");

/**
 * ============================================================
 * BOOKING CONTROLLER
 * ============================================================
 *
 * POST  /api/bookings
 * GET   /api/bookings
 * GET   /api/bookings/:id
 * PATCH /api/bookings/:id/status
 * GET   /api/bookings/admin/all
 *
 * ============================================================
 */

// ============================================================
// LOCATION HELPER
// Supports latitude/longitude and GeoJSON formats.
// ============================================================

function convertToGeoJSON(location) {
  if (!location || typeof location !== "object") {
    return null;
  }

  let latitude;
  let longitude;

  // Standard frontend format
  if (
    location.latitude !== undefined &&
    location.longitude !== undefined
  ) {
    latitude = Number(location.latitude);
    longitude = Number(location.longitude);
  }

  // GeoJSON format
  else if (
    Array.isArray(location.coordinates) &&
    location.coordinates.length >= 2
  ) {
    longitude = Number(location.coordinates[0]);
    latitude = Number(location.coordinates[1]);
  }

  else {
    return null;
  }

  const validCoordinates =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

  if (!validCoordinates) {
    return null;
  }

  return {
    type: "Point",
    coordinates: [longitude, latitude],
  };
}

// ============================================================
// CREATE BOOKING
// ============================================================

async function createBooking(req, res, next) {
  try {
    let {
      address,
      bookingDate,
      bookingTime,
      paymentMethod,
      paymentStatus,
      bookingStatus,
      totalAmount,
      products,
      job,
      serviceId,
      serviceName,
      pickupLocation,
      destinationLocation,
      distanceKm,
      estimatedCharge,
      estimatedArrival,
      customerId,
      customerName,
      customerEmail,
      customerPhone,
      workerId,
    } = req.body;

    console.log("========================================");
    console.log("CREATE BOOKING REQUEST");
    console.log("========================================");
    console.log("BOOKING USER:", req.user?.id);
    console.log("SELECTED WORKER:", workerId || "Automatic matching");

    // ========================================================
    // USER CHECK
    // ========================================================

    if (!req.user || !req.user.id) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required.",
      });
    }

    // ========================================================
    // VALIDATE SELECTED WORKER ID
    // ========================================================

    let selectedWorkerId = null;

    if (workerId) {
      if (!mongoose.isValidObjectId(workerId)) {
        return res.status(400).json({
          status: "error",
          message: "Invalid worker ID.",
        });
      }

      selectedWorkerId = new mongoose.Types.ObjectId(workerId);
    }

    // ========================================================
    // NORMALIZE ADDRESS
    // ========================================================

    if (typeof address === "string") {
      const addressText = address.trim();

      if (addressText) {
        const parts = addressText
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);

        const pincodeMatch = addressText.match(/\b\d{6}\b/);

        address = {
          houseNo: parts[0] || "",
          landmark: parts[1] || "",
          city: parts[2] || "",
          state: parts[3] || "",
          pincode: pincodeMatch ? pincodeMatch[0] : "",
          fullAddress: addressText,
        };
      }
    }

    // ========================================================
    // IF ADDRESS IS OBJECT
    // ========================================================

    if (
      address &&
      typeof address === "object" &&
      !Array.isArray(address)
    ) {
      address = {
        houseNo: address.houseNo || address.house || "",
        landmark: address.landmark || "",
        city: address.city || "",
        state: address.state || "",
        pincode:
          address.pincode ||
          address.postalCode ||
          address.zipCode ||
          "",
        fullAddress:
          address.fullAddress ||
          address.address ||
          "",
      };
    }

    // ========================================================
    // LOCATION DETECTION
    // ========================================================

    const needsDetection =
      !address ||
      !address.city ||
      !address.state ||
      !address.pincode;

    if (needsDetection) {
      try {
        const detected = await getLocationFromRequest(req);

        if (detected) {
          address = Object.assign({}, address || {}, detected);
        }
      } catch (err) {
        console.error(
          "Location detection failed:",
          err?.message || err
        );
      }
    }

    // ========================================================
    // FINAL ADDRESS VALIDATION
    // ========================================================

    if (!address) {
      return res.status(400).json({
        status: "error",
        message: "Address is required.",
      });
    }

    // ========================================================
    // BOOKING TIME
    // ========================================================

    if (!bookingTime) {
      bookingTime = new Date().toISOString();
    }

    // ========================================================
    // BOOKING DATE
    // ========================================================

    if (!bookingDate) {
      bookingDate = new Date().toISOString().split("T")[0];
    }

    if (!bookingDate) {
      return res.status(400).json({
        status: "error",
        message: "Booking date is required.",
      });
    }

    if (!bookingTime) {
      return res.status(400).json({
        status: "error",
        message: "Booking time is required.",
      });
    }

    // ========================================================
    // PRODUCTS
    // Only actual Product IDs belong here.
    // Service IDs must remain in serviceDetails.
    // ========================================================

    const safeProducts = Array.isArray(products)
      ? products
      : [];

    // ========================================================
    // RESOLVE SERVICE ID
    // ========================================================

    let resolvedServiceId = null;

    try {
      if (
        serviceId &&
        mongoose.isValidObjectId(serviceId)
      ) {
        resolvedServiceId = serviceId;
      } else {
        const serviceSearchName =
          serviceName || serviceId || job;

        if (serviceSearchName) {
          const escapedName = String(serviceSearchName)
            .trim()
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

          const service = await Service.findOne({
            name: {
              $regex: `^${escapedName}$`,
              $options: "i",
            },
            status: "active",
          }).select("_id name");

          if (service) {
            resolvedServiceId = service._id;
            serviceName = service.name || serviceName;
          }
        }
      }
    } catch (serviceError) {
      console.error(
        "SERVICE ID RESOLUTION ERROR:",
        serviceError.message
      );
    }

    console.log(
      "Resolved Service ID:",
      resolvedServiceId || "Not found"
    );

    // ========================================================
    // EXTRACT ACTUAL SERVICE DESTINATION
    //
    // Priority:
    // 1. destinationLocation
    // 2. top-level GeoJSON location
    // 3. pickupLocation fallback
    //
    // GeoJSON coordinates:
    // [longitude, latitude]
    // ========================================================

    let bookingLocation = null;

    if (destinationLocation !== undefined && destinationLocation !== null) {
      bookingLocation = convertToGeoJSON(destinationLocation);

      if (!bookingLocation) {
        return res.status(400).json({
          status: "error",
          message: "Invalid destination location. Please select a valid service address.",
        });
      }

      console.log(
        "Using CUSTOMER SERVICE DESTINATION:",
        bookingLocation
      );
    }

    // Fallback to frontend top-level GeoJSON location
    else if (req.body.location) {
      bookingLocation = convertToGeoJSON(req.body.location);

      if (bookingLocation) {
        console.log(
          "Using FRONTEND GEOJSON LOCATION:",
          bookingLocation
        );
      }
    }

    // Last fallback: current GPS location
    else if (pickupLocation) {
      bookingLocation = convertToGeoJSON(pickupLocation);

      if (bookingLocation) {
        console.log(
          "Using PICKUP GPS FALLBACK:",
          bookingLocation
        );
      }
    }

    if (!bookingLocation) {
      console.log(
        "No valid location provided. Worker matching will be skipped."
      );
    }

    // ========================================================
    // SELECTED WORKER VALIDATION
    // ========================================================

    if (selectedWorkerId) {
      if (!resolvedServiceId) {
        return res.status(400).json({
          status: "error",
          message:
            "A valid service is required when selecting a worker.",
        });
      }

      if (!bookingLocation) {
        return res.status(400).json({
          status: "400",
          message:
            "Valid service destination location is required when selecting a worker.",
        });
      }
    }

    // ========================================================
    // CREATE BOOKING
    // ========================================================

    const booking = await bookingService.createBooking({
      userId: req.user.id,

      products: safeProducts,

      address,

      bookingDate,

      bookingTime,

      paymentMethod: paymentMethod || "COD",

      paymentStatus: paymentStatus || "pending",

      bookingStatus: bookingStatus || "pending",

      totalAmount:
        Number(totalAmount) ||
        Number(estimatedCharge) ||
        0,

      location: bookingLocation,

      serviceDetails: {
        serviceId: resolvedServiceId || undefined,
        serviceName: serviceName || job || "",
        description: job || "",
      },

      // Customer-selected worker.
      // bookingService validates approval, availability,
      // profile completion, service and 5 KM distance.
      workerId: selectedWorkerId || undefined,
    });

    // ========================================================
    // BOOKING CREATED
    // Worker matching is handled inside bookingService.
    // ========================================================

    console.log("========================================");
    console.log("BOOKING CREATED SUCCESSFULLY");
    console.log("Booking MongoDB ID:", booking?._id);
    console.log("Booking Number:", booking?.bookingId);
    console.log("Service ID:", resolvedServiceId);
    console.log("Location:", bookingLocation);
    console.log(
      "Selected Worker:",
      selectedWorkerId || "Automatic matching"
    );
    console.log("Worker matching handled by bookingService.");
    console.log("========================================");

    return res.status(201).json({
      status: "success",
      message: "Booking created successfully.",
      data: booking,
    });

  } catch (err) {
    console.error(
      "CREATE BOOKING ERROR:",
      err?.message || err
    );

    console.error(
      "CREATE BOOKING STACK:",
      err?.stack || ""
    );

    next(err);
  }
}

// ============================================================
// GET LOGGED-IN USER BOOKINGS
// ============================================================

async function listBookings(req, res, next) {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required.",
      });
    }

    const bookings = await bookingService.getBookingsByUser(
      req.user.id
    );

    return res.json({
      status: "success",
      data: bookings,
    });

  } catch (err) {
    next(err);
  }
}

// ============================================================
// GET SINGLE BOOKING
// Registered customer phone is populated by bookingService.
// ============================================================

async function getBooking(req, res, next) {
  try {
    const booking = await bookingService.getBooking(
      req.params.id
    );

    if (!booking) {
      return res.status(404).json({
        status: "error",
        message: "Booking not found.",
      });
    }

    // ========================================================
    // ACCESS CHECK
    // Supports both populated and unpopulated userId.
    // ========================================================

    const bookingUserId =
      booking.userId?._id || booking.userId;

    if (
      String(bookingUserId) !== String(req.user.id) &&
      req.user.role !== "admin"
    ) {
      return res.status(403).json({
        status: "error",
        message: "Access denied.",
      });
    }

    return res.json({
      status: "success",
      data: booking,
    });

  } catch (err) {
    next(err);
  }
}

// ============================================================
// UPDATE BOOKING STATUS
// ============================================================

async function updateStatus(req, res, next) {
  try {
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({
        status: "error",
        message: "Booking status is required.",
      });
    }

    const booking = await bookingService.changeBookingStatus(
      req.params.id,
      status
    );

    if (!booking) {
      return res.status(404).json({
        status: "error",
        message: "Booking not found.",
      });
    }

    return res.json({
      status: "success",
      data: booking,
    });

  } catch (err) {
    next(err);
  }
}

// ============================================================
// ADMIN - GET ALL BOOKINGS
// ============================================================

async function adminAll(req, res, next) {
  try {
    const list = await bookingService.listAllBookings();

    return res.json({
      status: "success",
      data: list,
    });

  } catch (err) {
    next(err);
  }
}

// ============================================================
// EXPORT
// ============================================================

module.exports = {
  createBooking,
  listBookings,
  getBooking,
  updateStatus,
  adminAll,
};
