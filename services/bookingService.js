const Booking = require("../models/Booking");
const Address = require("../models/Address");
const workerMatchingService = require("./workerMatchingService");
const Service = require("../models/Service");
const mongoose = require("mongoose");

const generateBookingId = () => {
  return "BK-" + Date.now();
};

const generateOrderId = () => {
  return "ORD-" + Date.now();
};

// ============================================================
// RESOLVE SERVICE ID
// ============================================================

async function resolveServiceId(payload) {
  let serviceId = payload.serviceDetails?.serviceId || null;

  // Agar serviceId valid ObjectId nahi hai to name se search karo
  if (serviceId && !mongoose.isValidObjectId(serviceId)) {
    const serviceName = String(
      payload.serviceDetails?.serviceName || serviceId
    ).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const service = await Service.findOne({
      name: {
        $regex: `^${serviceName}$`,
        $options: "i",
      },
      status: "active",
    }).select("_id");

    serviceId = service?._id || null;
  }

  // Last fallback - existing automatic matching logic
  if (!serviceId && payload.products?.length > 0) {
    serviceId = payload.products[0].productId;
  }

  if (serviceId && mongoose.isValidObjectId(serviceId)) {
    return new mongoose.Types.ObjectId(serviceId);
  }

  return null;
}

// ============================================================
// VALIDATE BOOKING LOCATION
// ============================================================

function hasValidBookingLocation(location) {
  return Boolean(
    location &&
    location.type === "Point" &&
    Array.isArray(location.coordinates) &&
    location.coordinates.length === 2 &&
    Number.isFinite(Number(location.coordinates[0])) &&
    Number.isFinite(Number(location.coordinates[1])) &&
    Number(location.coordinates[0]) >= -180 &&
    Number(location.coordinates[0]) <= 180 &&
    Number(location.coordinates[1]) >= -90 &&
    Number(location.coordinates[1]) <= 90
  );
}

// ============================================================
// CREATE BOOKING
// ============================================================

async function createBooking(payload) {
  let addressId = null;

  const hasValidLocation = hasValidBookingLocation(
    payload.location
  );

  // MANUAL or AUTOMATIC selection mode
  const workerSelectionMode = payload.workerId
    ? "MANUAL"
    : "AUTOMATIC";

  // ==========================================================
  // SELECTED WORKER VALIDATION
  // ==========================================================

  let selectedWorker = null;
  let serviceId = null;

  if (payload.workerId) {
    if (!mongoose.isValidObjectId(payload.workerId)) {
      const error = new Error("Invalid selected worker ID.");
      error.statusCode = 400;
      throw error;
    }

    if (!hasValidLocation) {
      const error = new Error(
        "Valid customer service location is required for selected worker booking."
      );
      error.statusCode = 400;
      throw error;
    }

    serviceId = await resolveServiceId(payload);

    if (!serviceId) {
      const error = new Error(
        "Valid service is required for selected worker booking."
      );
      error.statusCode = 400;
      throw error;
    }

    // Check:
    // 1. Approved status
    // 2. Availability ON
    // 3. Complete worker profile
    // 4. Selected service category
    // 5. Maximum 5 KM distance

    const nearbyWorkers =
      await workerMatchingService.findNearbyWorkers(
        payload.location,
        serviceId
      );

    selectedWorker = nearbyWorkers.find(
      (worker) =>
        String(worker._id) === String(payload.workerId)
    );

    if (!selectedWorker) {
      const error = new Error(
        "Selected worker is not available for this service within 5 KM. Please select another worker."
      );

      error.statusCode = 409;
      throw error;
    }

    console.log(
      `Selected worker validated: ${selectedWorker._id}`
    );
  }

  // ==========================================================
  // SAVE CUSTOMER ADDRESS
  // ==========================================================

  if (payload.address) {
    const address = await Address.create({
      userId: payload.userId,
      houseNo: payload.address.houseNo || "",
      landmark: payload.address.landmark || "",
      city: payload.address.city || "",
      state: payload.address.state || "",
      pincode: payload.address.pincode || "",
    });

    addressId = address._id;
  }

  // ==========================================================
  // CREATE BOOKING
  // Worker is NOT assigned until acceptance.
  // ==========================================================

  let booking;

  try {
    booking = await Booking.create({
      userId: payload.userId,

      bookingId: generateBookingId(),

      orderId: generateOrderId(),

      // Save selection mode permanently.
      workerSelectionMode,

      products: payload.products || [],

      address: payload.address,

      addressId: addressId,

      bookingDate: payload.bookingDate,

      bookingTime: payload.bookingTime,

      paymentMethod: payload.paymentMethod || "COD",

      paymentStatus: "pending",

      bookingStatus: "pending",

      totalAmount: payload.totalAmount || 0,

      location: payload.location || {
        type: "Point",
        coordinates: [0, 0],
      },

      serviceDetails: payload.serviceDetails || {},
    });
  } catch (error) {
    // If booking creation fails, remove the address
    // created specifically for this booking.
    if (addressId) {
      await Address.deleteOne({
        _id: addressId,
      }).catch((cleanupError) => {
        console.error(
          "ADDRESS CLEANUP ERROR:",
          cleanupError.message
        );
      });
    }

    throw error;
  }

  // ==========================================================
  // WORKER MATCHING
  // ==========================================================

  if (hasValidLocation) {

    // ------------------------------------------------------
    // CASE 1: CUSTOMER SELECTED A WORKER
    // Send request ONLY to selected worker.
    // Automatic matching will NOT run.
    // ------------------------------------------------------

    if (workerSelectionMode === "MANUAL") {
      try {
        console.log(
          `Sending selected worker request for booking ${booking.bookingId}`
        );

        await workerMatchingService.sendSelectedWorkerBookingRequest(
          booking._id,
          payload.workerId
        );

        console.log(
          `Booking ${booking.bookingId}: Request sent ONLY to selected worker ${selectedWorker._id}`
        );

      } catch (error) {
        console.error(
          `Selected worker request failed for booking ${booking.bookingId}:`,
          error.message
        );

        // Do not leave a false successful booking.
        // Remove the newly created booking and address.
        await Booking.deleteOne({
          _id: booking._id,
        });

        if (addressId) {
          await Address.deleteOne({
            _id: addressId,
          });
        }

        // IMPORTANT:
        // Do not execute automatic matching here.
        throw error;
      }

      // Manual selection ends here.
      // No automatic matching after this return.
      return booking;
    }

    // ------------------------------------------------------
    // CASE 2: AUTOMATIC WORKER MATCHING
    // Existing automatic matching behavior is preserved.
    // ------------------------------------------------------

    try {
      serviceId = await resolveServiceId(payload);

      if (serviceId) {
        console.log(
          `Starting automatic worker search for booking ${booking.bookingId} with serviceId: ${serviceId}`
        );

        const nearbyWorkers =
          await workerMatchingService.findNearbyWorkers(
            payload.location,
            serviceId
          );

        console.log(
          `Found ${nearbyWorkers.length} nearby workers for booking ${booking.bookingId}`
        );

        if (nearbyWorkers.length > 0) {
          await workerMatchingService.sendBookingRequests(
            booking._id,
            nearbyWorkers
          );

          console.log(
            `Booking ${booking.bookingId}: Sent requests to ${nearbyWorkers.length} nearby workers`
          );
        } else {
          console.log(
            `Booking ${booking.bookingId}: No nearby workers found within 5 KM`
          );

          booking.bookingStatus = "SEARCHING_WORKER";
          await booking.save();
        }
      } else {
        console.log(
          `Booking ${booking.bookingId}: No serviceId found, skipping worker matching`
        );
      }
    } catch (error) {
      console.error(
        `Error in automatic worker matching for booking ${booking.bookingId}:`,
        error.message
      );

      console.error("Error stack:", error.stack);

      booking.bookingStatus = "SEARCHING_WORKER";
      await booking.save();
    }

  } else {
    console.log(
      `Booking ${booking.bookingId}: No valid location provided, skipping worker matching`
    );
  }

  return booking;
}

// ============================================================
// GET BOOKINGS BY USER
// ============================================================

async function getBookingsByUser(userId) {
  return await Booking.find({ userId })
    .populate("products.productId")
    .sort({ createdAt: -1 });
}

// ============================================================
// GET SINGLE BOOKING
// Populate only registered customer phone.
// Customer name and email are not populated.
// ============================================================

async function getBooking(id) {
  return await Booking.findById(id)
    .populate({
      path: "userId",
      select: "phone",
    })
    .populate("products.productId");
}

// ============================================================
// CHANGE BOOKING STATUS
// ============================================================

async function changeBookingStatus(id, status) {
  return await Booking.findByIdAndUpdate(
    id,
    { bookingStatus: status },
    { new: true }
  );
}

// ============================================================
// LIST ALL BOOKINGS
// ============================================================

async function listAllBookings() {
  return await Booking.find()
    .populate("userId")
    .populate("products.productId")
    .sort({ createdAt: -1 });
}

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  createBooking,
  getBookingsByUser,
  getBooking,
  changeBookingStatus,
  listAllBookings,
};
