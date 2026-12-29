const mongoose = require("mongoose");

const Worker = require("../models/Worker");
const Booking = require("../models/Booking");
const BookingRequest = require("../models/BookingRequest");
const Service = require("../models/Service");
const User = require("../models/User");

const workerService = require("./workerService");

const MAX_DISTANCE_METERS = 5000; // 5 KM

// =====================================================
// COMMON ERROR
// =====================================================

function createError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// =====================================================
// CHECK WORKER ELIGIBILITY
// =====================================================

function isEligibleWorker(worker) {
  return Boolean(
    worker &&
      worker.status === "approved" &&
      worker.availabilityStatus === "ON" &&
      workerService.isWorkerProfileComplete(worker)
  );
}

// =====================================================
// VALIDATE LOCATION
// =====================================================

function validateLocation(location) {
  if (
    !location ||
    location.type !== "Point" ||
    !Array.isArray(location.coordinates) ||
    location.coordinates.length !== 2
  ) {
    throw createError("Invalid booking location.");
  }

  const longitude = Number(location.coordinates[0]);
  const latitude = Number(location.coordinates[1]);

  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    throw createError("Invalid booking coordinates.");
  }

  return [longitude, latitude];
}

// =====================================================
// CALCULATE DISTANCE
// =====================================================

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3;

  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;

  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) ** 2 +
    Math.cos(phi1) *
      Math.cos(phi2) *
      Math.sin(deltaLambda / 2) ** 2;

  const c =
    2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

// =====================================================
// FIND NEARBY ELIGIBLE WORKERS
// =====================================================

async function findNearbyWorkers(bookingLocation, serviceId) {
  const [longitude, latitude] = validateLocation(bookingLocation);

  if (
    !serviceId ||
    !mongoose.Types.ObjectId.isValid(serviceId)
  ) {
    throw createError("Valid service ID is required.");
  }

  const nearbyWorkers = await Worker.find({
    location: {
      $near: {
        $geometry: {
          type: "Point",
          coordinates: [longitude, latitude],
        },
        $maxDistance: MAX_DISTANCE_METERS,
      },
    },

    status: "approved",
    availabilityStatus: "ON",

    serviceCategory: {
      $in: [new mongoose.Types.ObjectId(serviceId)],
    },
  })
    .populate("serviceCategory")
    .lean();

  return nearbyWorkers
    .filter((worker) => isEligibleWorker(worker))
    .map((worker) => {
      let distance = 0;

      if (
        worker.location &&
        Array.isArray(worker.location.coordinates) &&
        worker.location.coordinates.length === 2
      ) {
        distance = calculateDistance(
          latitude,
          longitude,
          Number(worker.location.coordinates[1]),
          Number(worker.location.coordinates[0])
        );
      }

      return {
        ...worker,
        distance,
      };
    })
    .filter(
      (worker) =>
        Number.isFinite(worker.distance) &&
        worker.distance <= MAX_DISTANCE_METERS
    );
}

// =====================================================
// GET BOOKING SERVICE ID
// =====================================================

function getBookingServiceId(booking) {
  let serviceId = booking.serviceDetails?.serviceId;

  if (!serviceId && booking.products?.length > 0) {
    serviceId = booking.products[0].productId;
  }

  if (
    serviceId &&
    mongoose.Types.ObjectId.isValid(serviceId)
  ) {
    return new mongoose.Types.ObjectId(serviceId);
  }

  return null;
}

// =====================================================
// SEND BOOKING REQUEST TO SELECTED WORKER ONLY
// =====================================================

async function sendSelectedWorkerBookingRequest(
  bookingId,
  workerId
) {
  if (
    !mongoose.Types.ObjectId.isValid(bookingId) ||
    !mongoose.Types.ObjectId.isValid(workerId)
  ) {
    throw createError("Invalid booking ID or worker ID.");
  }

  const booking = await Booking.findById(bookingId);

  if (!booking) {
    throw createError("Booking not found.", 404);
  }

  if (booking.workerId) {
    throw createError(
      "Booking is already assigned to a worker.",
      409
    );
  }

  const serviceId = getBookingServiceId(booking);

  if (!serviceId) {
    throw createError("Valid service ID is required.");
  }

  const [longitude, latitude] = validateLocation(
    booking.location
  );

  // Only fetch the worker selected by the customer.
  const worker = await Worker.findById(workerId).lean();

  if (!worker) {
    throw createError("Selected worker not found.", 404);
  }

  if (!isEligibleWorker(worker)) {
    throw createError(
      "Selected worker is not approved, profile-complete and online.",
      409
    );
  }

  // Verify that the selected worker provides this service.
  const workerServices = Array.isArray(worker.serviceCategory)
    ? worker.serviceCategory
    : [];

  const providesService = workerServices.some((service) => {
    const currentServiceId =
      service && typeof service === "object"
        ? service._id || service.id
        : service;

    return (
      currentServiceId &&
      currentServiceId.toString() === serviceId.toString()
    );
  });

  if (!providesService) {
    throw createError(
      "Selected worker does not provide this service.",
      409
    );
  }

  // Verify worker's current location.
  if (
    !worker.location ||
    !Array.isArray(worker.location.coordinates) ||
    worker.location.coordinates.length !== 2
  ) {
    throw createError(
      "Selected worker location is not available.",
      409
    );
  }

  const workerLongitude = Number(
    worker.location.coordinates[0]
  );

  const workerLatitude = Number(
    worker.location.coordinates[1]
  );

  if (
    !Number.isFinite(workerLongitude) ||
    !Number.isFinite(workerLatitude) ||
    workerLongitude < -180 ||
    workerLongitude > 180 ||
    workerLatitude < -90 ||
    workerLatitude > 90
  ) {
    throw createError(
      "Selected worker has invalid location.",
      409
    );
  }

  const distance = calculateDistance(
    latitude,
    longitude,
    workerLatitude,
    workerLongitude
  );

  if (
    !Number.isFinite(distance) ||
    distance > MAX_DISTANCE_METERS
  ) {
    throw createError(
      "Selected worker is outside the 5 KM service area. Please select another worker.",
      409
    );
  }

  // Check existing request because BookingRequest has a unique
  // bookingId + workerId index.
  let request = await BookingRequest.findOne({
    bookingId: booking._id,
    workerId: worker._id,
  });

  if (request) {
    if (["SENT", "PENDING"].includes(request.status)) {
      return request;
    }

    // Allow the customer to select the same worker again
    // after a previous rejection or expired request.
    if (
      ["REJECTED", "EXPIRED", "CANCELLED"].includes(
        request.status
      )
    ) {
      request.userId = booking.userId;
      request.serviceId = serviceId;
      request.distance = distance;
      request.status = "SENT";
      request.sentAt = new Date();
      request.acceptedAt = undefined;
      request.rejectedAt = undefined;
      request.expiredAt = undefined;
      request.cancelledAt = undefined;

      await request.save();

      return request;
    }

    throw createError(
      "This worker request has already been processed.",
      409
    );
  }

  // Create a request for this worker only.
  request = await BookingRequest.create({
    bookingId: booking._id,
    workerId: worker._id,
    userId: booking.userId,
    serviceId,
    distance,
    status: "SENT",
    sentAt: new Date(),
  });

  return request;
}

// =====================================================
// SEND AUTOMATIC BOOKING REQUESTS
// =====================================================

async function sendBookingRequests(bookingId, workers) {
  if (!Array.isArray(workers) || workers.length === 0) {
    return [];
  }

  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw createError("Invalid booking ID.");
  }

  const booking = await Booking.findById(bookingId);

  if (!booking) {
    throw createError("Booking not found.", 404);
  }

  if (booking.workerId) {
    throw createError(
      "Booking is already assigned to a worker.",
      409
    );
  }

  // Never send automatic requests for a manually selected booking.
  if (booking.workerSelectionMode === "MANUAL") {
    throw createError(
      "This booking has a manually selected worker. Automatic matching is disabled.",
      409
    );
  }

  const serviceId = getBookingServiceId(booking);

  if (!serviceId) {
    throw createError(
      "Valid service ID is required to create booking requests."
    );
  }

  const [longitude, latitude] = validateLocation(
    booking.location
  );

  const workerIds = [
    ...new Set(
      workers
        .filter(
          (worker) =>
            worker &&
            worker._id &&
            mongoose.Types.ObjectId.isValid(worker._id)
        )
        .map((worker) => worker._id.toString())
    ),
  ];

  if (workerIds.length === 0) {
    return [];
  }

  // Re-check current worker eligibility and distance.
  const eligibleWorkers = await Worker.find({
    _id: {
      $in: workerIds.map(
        (id) => new mongoose.Types.ObjectId(id)
      ),
    },
    status: "approved",
    availabilityStatus: "ON",
    serviceCategory: {
      $in: [serviceId],
    },
  }).lean();

  const eligibleMap = new Map();

  for (const worker of eligibleWorkers) {
    if (!isEligibleWorker(worker)) continue;

    if (
      !worker.location ||
      !Array.isArray(worker.location.coordinates) ||
      worker.location.coordinates.length !== 2
    ) {
      continue;
    }

    const distance = calculateDistance(
      latitude,
      longitude,
      Number(worker.location.coordinates[1]),
      Number(worker.location.coordinates[0])
    );

    if (
      !Number.isFinite(distance) ||
      distance > MAX_DISTANCE_METERS
    ) {
      continue;
    }

    eligibleMap.set(worker._id.toString(), {
      worker,
      distance,
    });
  }

  const createdRequests = [];

  for (const workerId of workerIds) {
    const currentWorker = eligibleMap.get(workerId);

    if (!currentWorker) continue;

    const existingRequest = await BookingRequest.findOne({
      bookingId,
      workerId: currentWorker.worker._id,
    });

    if (existingRequest) {
      continue;
    }

    const request = await BookingRequest.create({
      bookingId,
      workerId: currentWorker.worker._id,
      userId: booking.userId,
      serviceId,
      distance: currentWorker.distance,
      status: "SENT",
      sentAt: new Date(),
    });

    createdRequests.push(request);
  }

  return createdRequests;
}

// =====================================================
// GET WORKER REQUESTS
// =====================================================

async function getWorkerRequests(workerId) {
  if (!mongoose.Types.ObjectId.isValid(workerId)) {
    throw createError("Invalid worker ID.");
  }

  const worker = await Worker.findById(workerId).lean();

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  if (!isEligibleWorker(worker)) {
    throw createError(
      "Worker must be approved, profile-complete and online to receive booking requests.",
      403
    );
  }

  const requests = await BookingRequest.find({
    workerId,
    status: {
      $in: ["PENDING", "SENT"],
    },
  })
    .populate({
      path: "bookingId",
      populate: {
        path: "userId",
        select: "phone",
      },
    })
    .populate({
      path: "userId",
      select: "phone",
    })
    .populate("serviceId")
    .sort({ createdAt: -1 })
    .lean();

  return requests;
}

// =====================================================
// GET WORKER REQUEST HISTORY
// =====================================================


// =====================================================
// GET WORKER REQUEST HISTORY
// =====================================================


async function getWorkerRequestHistory(workerId) {
  if (!mongoose.Types.ObjectId.isValid(workerId)) {
    throw createError("Invalid worker ID.");
  }

  const worker = await Worker.findById(workerId).lean();

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  // Fetch all accepted requests for this worker.
  const history = await BookingRequest.find({
    workerId: new mongoose.Types.ObjectId(workerId),
    status: "ACCEPTED",
  })
    .populate("bookingId")
    .populate("serviceId")
    .sort({
      acceptedAt: -1,
      createdAt: -1,
    })
    .lean();

  // Fetch customer phone numbers directly from User collection.
  const result = await Promise.all(
    history.map(async (item) => {
      const booking =
        item.bookingId &&
        typeof item.bookingId === "object"
          ? item.bookingId
          : null;

      const userId = item.userId || booking?.userId;

      const user = userId
        ? await User.findById(userId)
            .select("phone")
            .lean()
        : null;

      return {
        ...item,
        customer: {
          phone: user?.phone || "",
        },
      };
    })
  );

  console.log(
    "WORKER REQUEST HISTORY:",
    {
      workerId: workerId.toString(),
      total: result.length,
      requests: result.map((item) => ({
        requestId: item._id,
        status: item.status,
        bookingId: item.bookingId?._id,
        customerPhone: item.customer?.phone,
      })),
    }
  );

  return result;
}


// =====================================================
// ACCEPT BOOKING REQUEST
// =====================================================

async function acceptBookingRequest(requestId, workerId) {
  if (
    !mongoose.Types.ObjectId.isValid(requestId) ||
    !mongoose.Types.ObjectId.isValid(workerId)
  ) {
    throw createError("Invalid request or worker ID.");
  }

  const session = await mongoose.startSession();

  try {
    let response;

    await session.withTransaction(async () => {
      const worker = await Worker.findById(workerId).session(
        session
      );

      if (!worker) {
        throw createError("Worker not found.", 404);
      }

      if (!isEligibleWorker(worker)) {
        throw createError(
          "Only approved, profile-complete and online workers can accept bookings.",
          403
        );
      }

      const request = await BookingRequest.findOne({
        _id: requestId,
        workerId,
      }).session(session);

      if (!request) {
        throw createError("Booking request not found.", 404);
      }

      if (!["SENT", "PENDING"].includes(request.status)) {
        throw createError(
          "Booking request has already been processed.",
          409
        );
      }

      const booking = await Booking.findById(
        request.bookingId
      ).session(session);

      if (!booking) {
        throw createError("Booking not found.", 404);
      }

      if (
        booking.workerId &&
        booking.workerId.toString() !== workerId.toString()
      ) {
        throw createError(
          "Booking already assigned to another worker.",
          409
        );
      }

      if (
        booking.workerId &&
        booking.workerId.toString() === workerId.toString()
      ) {
        response = {
          booking,
          request,
        };
        return;
      }

      // Re-check service and distance before accepting.
      const serviceId = getBookingServiceId(booking);
      const [longitude, latitude] = validateLocation(
        booking.location
      );

      const workerServices = Array.isArray(worker.serviceCategory)
        ? worker.serviceCategory
        : [];

      const providesService = workerServices.some((service) => {
        const currentServiceId =
          service && typeof service === "object"
            ? service._id || service.id
            : service;

        return (
          currentServiceId &&
          serviceId &&
          currentServiceId.toString() === serviceId.toString()
        );
      });

      if (!providesService) {
        throw createError(
          "Worker does not provide this booking service.",
          409
        );
      }

      if (
        !worker.location ||
        !Array.isArray(worker.location.coordinates) ||
        worker.location.coordinates.length !== 2
      ) {
        throw createError(
          "Worker location is not available.",
          409
        );
      }

      const distance = calculateDistance(
        latitude,
        longitude,
        Number(worker.location.coordinates[1]),
        Number(worker.location.coordinates[0])
      );

      if (
        !Number.isFinite(distance) ||
        distance > MAX_DISTANCE_METERS
      ) {
        throw createError(
          "Worker is now outside the 5 KM service area.",
          409
        );
      }

      booking.workerId = workerId;
      booking.bookingStatus = "accepted";

      await booking.save({ session });

      request.status = "ACCEPTED";
      request.acceptedAt = new Date();

      await request.save({ session });

      await BookingRequest.updateMany(
        {
          bookingId: request.bookingId,
          workerId: {
            $ne: workerId,
          },
          status: {
            $in: ["PENDING", "SENT"],
          },
        },
        {
          $set: {
            status: "EXPIRED",
            expiredAt: new Date(),
          },
        },
        {
          session,
        }
      );

      response = {
        booking,
        request,
      };
    });

    return response;
  } finally {
    await session.endSession();
  }
}

// =====================================================
// REJECT BOOKING REQUEST
// =====================================================

async function rejectBookingRequest(requestId, workerId) {
  if (
    !mongoose.Types.ObjectId.isValid(requestId) ||
    !mongoose.Types.ObjectId.isValid(workerId)
  ) {
    throw createError("Invalid request or worker ID.");
  }

  const worker = await Worker.findById(workerId).lean();

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  if (
    worker.status !== "approved" ||
    !workerService.isWorkerProfileComplete(worker)
  ) {
    throw createError(
      "Only approved workers can reject booking requests.",
      403
    );
  }

  const request = await BookingRequest.findOne({
    _id: requestId,
    workerId,
  });

  if (!request) {
    throw createError("Booking request not found.", 404);
  }

  if (!["SENT", "PENDING"].includes(request.status)) {
    throw createError(
      "Booking request has already been processed.",
      409
    );
  }

  request.status = "REJECTED";
  request.rejectedAt = new Date();

  await request.save();

  const booking = await Booking.findById(request.bookingId);

  if (booking && !booking.workerId) {
    const pendingRequests = await BookingRequest.countDocuments({
      bookingId: request.bookingId,
      status: {
        $in: ["PENDING", "SENT"],
      },
    });

    if (pendingRequests === 0) {
      booking.bookingStatus = "SEARCHING_WORKER";
      await booking.save();

      console.log(
        `Booking ${booking.bookingId}: Requests finished. Waiting for customer to select again or automatic matching to continue.`
      );
    }
  }

  return request;
}

// =====================================================
// GET ASSIGNED BOOKING
// =====================================================

async function getAssignedBooking(workerId) {
  const booking = await Booking.findOne({
    workerId,
    bookingStatus: {
      $in: ["accepted", "started"],
    },
  })
    .populate("userId", "phone")
    .populate("products.productId")
    .lean();

  if (!booking) {
    return null;
  }

  const user =
    booking.userId &&
    typeof booking.userId === "object"
      ? booking.userId
      : await User.findById(booking.userId)
          .select("phone")
          .lean();

  return {
    ...booking,
    customer: {
      phone: user?.phone || "",
    },
  };
}

// =====================================================
// GET WORKER COMPLETED JOBS
// =====================================================

async function getWorkerCompletedJobs(workerId) {
  if (!mongoose.Types.ObjectId.isValid(workerId)) {
    throw createError("Invalid worker ID.");
  }

  const worker = await Worker.findById(workerId).lean();

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  const bookings = await Booking.find({
    workerId: new mongoose.Types.ObjectId(workerId),
    bookingStatus: "completed",
  })
    .populate("userId", "phone")
    .populate("products.productId")
    .sort({
      updatedAt: -1,
      createdAt: -1,
    })
    .lean();

  return bookings.map((booking) => {
    const user =
      booking.userId &&
      typeof booking.userId === "object"
        ? booking.userId
        : null;

    return {
      ...booking,
      customer: {
        phone: user?.phone || "",
      },
    };
  });
}

// =====================================================
// MARK WORKER BOOKING PAYMENT AS PAID
// =====================================================

async function markBookingPaymentPaid(
  bookingId,
  workerId,
  paymentData = {}
) {
  if (
    !mongoose.Types.ObjectId.isValid(bookingId) ||
    !mongoose.Types.ObjectId.isValid(workerId)
  ) {
    throw createError("Invalid booking ID or worker ID.");
  }

  const worker = await Worker.findById(workerId).lean();

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  if (
    worker.status !== "approved" ||
    !workerService.isWorkerProfileComplete(worker)
  ) {
    throw createError(
      "Only approved workers with complete profiles can update payment.",
      403
    );
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    workerId: new mongoose.Types.ObjectId(workerId),
  });

  if (!booking) {
    throw createError(
      "Booking not found or not assigned to this worker.",
      404
    );
  }

  if (booking.bookingStatus !== "completed") {
    throw createError(
      "Payment can only be marked paid for completed bookings.",
      400
    );
  }

  if (booking.paymentStatus === "paid") {
    throw createError(
      "Payment has already been marked as paid.",
      409
    );
  }

  if (booking.paymentStatus !== "pending") {
    throw createError(
      "Only pending payments can be marked as paid.",
      400
    );
  }

  const paidAmount = Number(paymentData.paidAmount);
  const totalAmount = Number(booking.totalAmount || 0);

  if (
    paymentData.paidAmount === undefined ||
    !Number.isFinite(paidAmount) ||
    paidAmount < 0
  ) {
    throw createError("Valid paid amount is required.");
  }

  if (Math.abs(paidAmount - totalAmount) > 0.01) {
    throw createError(
      `Payment amount must match booking amount: ${totalAmount}.`,
      400
    );
  }

  if (paymentData.paymentMethod !== undefined) {
    if (
      typeof paymentData.paymentMethod !== "string" ||
      !paymentData.paymentMethod.trim()
    ) {
      throw createError("Invalid payment method.");
    }

    booking.paymentMethod =
      paymentData.paymentMethod.trim();
  }

  booking.paymentStatus = "paid";

  await booking.save();

  return booking;
}

// =====================================================
// UPDATE BOOKING STATUS
// =====================================================

async function updateBookingStatus(
  bookingId,
  workerId,
  status
) {
  const worker = await Worker.findById(workerId).lean();

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  if (
    worker.status !== "approved" ||
    !workerService.isWorkerProfileComplete(worker)
  ) {
    throw createError(
      "Only approved workers with complete profiles can update bookings.",
      403
    );
  }

  const validStatuses = [
    "accepted",
    "started",
    "completed",
    "cancelled",
  ];

  if (!validStatuses.includes(status)) {
    throw createError("Invalid booking status.");
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    workerId,
  });

  if (!booking) {
    throw createError(
      "Booking not found or not assigned to this worker.",
      404
    );
  }

  if (
    status === "started" &&
    booking.bookingStatus !== "accepted"
  ) {
    throw createError(
      "Only accepted bookings can be started."
    );
  }

  if (
    status === "completed" &&
    booking.bookingStatus !== "started"
  ) {
    throw createError(
      "Only started bookings can be completed."
    );
  }

  if (
    status === "cancelled" &&
    !["accepted", "started"].includes(
      booking.bookingStatus
    )
  ) {
    throw createError(
      "This booking cannot be cancelled."
    );
  }

  booking.bookingStatus = status;
  await booking.save();

  // Worker cancellation handling.
  if (status === "cancelled") {
    booking.workerId = null;
    booking.bookingStatus = "SEARCHING_WORKER";

    await booking.save();

    // MANUAL booking: wait for customer to select another worker.
    // AUTOMATIC booking: preserve existing automatic re-matching.
    if (booking.workerSelectionMode !== "MANUAL") {
      try {
        const serviceId = getBookingServiceId(booking);

        if (serviceId && booking.location?.coordinates) {
          const nearbyWorkers = await findNearbyWorkers(
            booking.location,
            serviceId
          );

          if (nearbyWorkers.length > 0) {
            await sendBookingRequests(
              booking._id,
              nearbyWorkers
            );

            console.log(
              `Booking ${booking.bookingId}: Re-sent requests to ${nearbyWorkers.length} nearby workers after cancellation`
            );
          }
        }
      } catch (error) {
        console.error(
          `Error in re-sending worker requests for cancelled booking ${booking.bookingId}:`,
          error.message
        );
      }
    } else {
      console.log(
        `Booking ${booking.bookingId}: Manually selected worker cancelled. Waiting for customer to select another worker.`
      );
    }
  }

  return booking;
}

// =====================================================
// GET WORKER LOCATION
// =====================================================

async function getWorkerLocation(workerId) {
  const worker = await Worker.findById(workerId);

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  return worker.location;
}

// =====================================================
// UPDATE WORKER LOCATION
// =====================================================

async function updateWorkerLocation(
  workerId,
  latitude,
  longitude
) {
  const lat = Number(latitude);
  const lng = Number(longitude);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw createError("Invalid latitude or longitude.");
  }

  const worker = await Worker.findById(workerId);

  if (!worker) {
    throw createError("Worker not found.", 404);
  }

  worker.location = {
    type: "Point",
    coordinates: [lng, lat],
  };

  await worker.save();

  return worker;
}

// =====================================================
// GET TOP RATED NEARBY WORKERS FOR CUSTOMER
// =====================================================

async function getTopRatedNearbyWorkers(
  bookingLocation,
  serviceId
) {
  const workers = await findNearbyWorkers(
    bookingLocation,
    serviceId
  );

  return workers
    .sort((a, b) => {
      const ratingDifference =
        (Number(b.rating) || 0) -
        (Number(a.rating) || 0);

      if (ratingDifference !== 0) {
        return ratingDifference;
      }

      const reviewDifference =
        (Number(b.totalReviews) || 0) -
        (Number(a.totalReviews) || 0);

      if (reviewDifference !== 0) {
        return reviewDifference;
      }

      return (
        (Number(a.distance) || 0) -
        (Number(b.distance) || 0)
      );
    })
    .map((worker) => ({
      _id: worker._id,
      name: worker.name || "Service Partner",
      profileImage: worker.profileImage || "",
      experience: worker.experience || 0,
      serviceCategory: worker.serviceCategory || [],
      rating: Number(worker.rating) || 0,
      totalReviews: Number(worker.totalReviews) || 0,
      distance:
        Math.round(
          (Number(worker.distance) || 0) / 100
        ) / 10,
      availabilityStatus: worker.availabilityStatus,
      status: worker.status,
    }));
}

// =====================================================
// EXPORT
// =====================================================

module.exports = {
  findNearbyWorkers,
  sendBookingRequests,
  sendSelectedWorkerBookingRequest,
  getWorkerRequests,
  getWorkerRequestHistory,
  acceptBookingRequest,
  rejectBookingRequest,
  getAssignedBooking,
  getWorkerCompletedJobs,
  markBookingPaymentPaid,
  updateBookingStatus,
  getWorkerLocation,
  updateWorkerLocation,
  getTopRatedNearbyWorkers,
};