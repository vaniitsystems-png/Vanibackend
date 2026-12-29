const Worker = require("../models/Worker");
const Service = require("../models/Service");

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// =====================================================
// GENERATE TOKEN
// =====================================================

function generateToken(worker) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured");
  }

  if (!worker || !worker._id) {
    throw new Error("Invalid worker data for token generation");
  }

  return jwt.sign(
    {
      id: worker._id.toString(),
      role: "worker",
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    }
  );
}

// =====================================================
// CHECK WORKER PROFILE COMPLETION
// =====================================================

function isWorkerProfileComplete(worker) {
  if (!worker) return false;

  const hasText = (value) =>
    typeof value === "string" && value.trim().length > 0;

  return (
    hasText(worker.name) &&
    hasText(worker.phone) &&
    hasText(worker.address) &&
    hasText(worker.city) &&
    hasText(worker.state) &&
    hasText(worker.pincode) &&
    Number(worker.experience) >= 0 &&
    Array.isArray(worker.serviceCategory) &&
    worker.serviceCategory.length > 0 &&
    hasText(worker.kycDocuments?.aadhaar) &&
    hasText(worker.kycDocuments?.pan)
  );
}

// =====================================================
// WORKER REGISTER (LEGACY - OTP FLOW USES OTP CONTROLLER)
// =====================================================

async function registerWorker(data) {
  data = data || {};

  const email = String(data.email || "").trim().toLowerCase();
  const phone = String(data.phone || "").trim();
  const name = String(data.name || "").trim();
  const password = String(data.password || "");

  if (!name) {
    throw { statusCode: 400, message: "Name is required." };
  }

  if (!email) {
    throw { statusCode: 400, message: "Email is required." };
  }

  if (!phone) {
    throw { statusCode: 400, message: "Phone is required." };
  }

  if (!password) {
    throw { statusCode: 400, message: "Password is required." };
  }

  if (password.length < 6) {
    throw {
      statusCode: 400,
      message: "Password must be at least 6 characters.",
    };
  }

  const existingWorker = await Worker.findOne({ email }).select("_id email");

  if (existingWorker) {
    throw {
      statusCode: 409,
      message: "Worker with this email already exists.",
    };
  }

  const existingWorkerByPhone = await Worker.findOne({ phone }).select("_id phone");

  if (existingWorkerByPhone) {
    throw {
      statusCode: 409,
      message: "Worker with this phone number already exists.",
    };
  }

  const saltRounds = Number(process.env.BCRYPT_ROUNDS) || 12;
  const passwordHash = await bcrypt.hash(password, saltRounds);

  if (!passwordHash || typeof passwordHash !== "string") {
    throw { statusCode: 500, message: "Password hashing failed." };
  }

  const worker = await Worker.create({
    name,
    phone,
    email,
    passwordHash,
    profileImage: data.profileImage || "",
    address: data.address || "",
    city: data.city || "",
    state: data.state || "",
    pincode: data.pincode || "",
    experience: Number(data.experience) || 0,
    serviceCategory: Array.isArray(data.serviceCategory)
      ? data.serviceCategory
      : [],
    kycDocuments: {
      aadhaar: data.kycDocuments?.aadhaar || data.aadhaar || "",
      pan: data.kycDocuments?.pan || data.pan || "",
      certificate:
        data.kycDocuments?.certificate || data.certificate || "",
    },
    availabilityStatus: "OFF",
    status: "pending",
    totalJobs: 0,
    completedJobs: 0,
    rating: 0,
    role: "worker",
    location: {
      type: "Point",
      coordinates:
        Array.isArray(data.location?.coordinates) &&
        data.location.coordinates.length === 2
          ? data.location.coordinates
          : [0, 0],
    },
  });

  const token = generateToken(worker);

  return {
    token,
    user: {
      id: worker._id.toString(),
      name: worker.name,
      email: worker.email,
      phone: worker.phone,
      role: "worker",
      status: worker.status,
    },
    worker,
    requiresLogin: false,
  };
}

// =====================================================
// WORKER LOGIN (LEGACY - OTP FLOW USES OTP CONTROLLER)
// =====================================================

async function loginWorker(email, password) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const loginPassword = String(password || "");

  if (!normalizedEmail) {
    throw { statusCode: 400, message: "Email is required." };
  }

  if (!loginPassword) {
    throw { statusCode: 400, message: "Password is required." };
  }

  const worker = await Worker.findOne({
    email: normalizedEmail,
  }).select("+passwordHash");

  if (!worker) {
    throw {
      statusCode: 401,
      message: "Invalid email or password.",
    };
  }

  if (worker.status === "blocked") {
    throw { statusCode: 403, message: "Your account is blocked." };
  }

  if (worker.status === "rejected") {
    throw {
      statusCode: 403,
      message: "Your worker account has been rejected.",
    };
  }

  if (!worker.passwordHash || typeof worker.passwordHash !== "string") {
    throw {
      statusCode: 500,
      message: "Worker password is not configured. Please reset the worker password.",
    };
  }

  let match = false;

  try {
    match = await bcrypt.compare(loginPassword, worker.passwordHash);
  } catch (bcryptError) {
    console.error("WORKER BCRYPT ERROR:", bcryptError);
    throw {
      statusCode: 500,
      message: "Password verification failed.",
    };
  }

  if (!match) {
    throw { statusCode: 401, message: "Wrong password." };
  }

  const token = generateToken(worker);

  return {
    token,
    user: {
      id: worker._id.toString(),
      name: worker.name,
      email: worker.email,
      phone: worker.phone,
      role: "worker",
      status: worker.status,
    },
    worker,
    requiresLogin: false,
  };
}

// =====================================================
// PROFILE
// =====================================================

async function getProfile(workerId) {
  if (!workerId) {
    throw { statusCode: 400, message: "Worker ID is required." };
  }

  return await Worker.findById(workerId).populate("serviceCategory");
}

// =====================================================
// UPDATE PROFILE
// =====================================================

async function updateProfile(workerId, data) {
  if (!workerId) {
    throw { statusCode: 400, message: "Worker ID is required." };
  }

  data = data || {};

  const allowedFields = [
    "name",
    "phone",
    "profileImage",
    "address",
    "city",
    "state",
    "pincode",
    "experience",
    "serviceCategory",
  ];

  const updateData = {};

  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(data, field)) {
      updateData[field] = data[field];
    }
  }

  if (Object.prototype.hasOwnProperty.call(updateData, "name")) {
    updateData.name = String(updateData.name || "").trim();

    if (!updateData.name) {
      throw { statusCode: 400, message: "Name cannot be empty." };
    }
  }

  if (Object.prototype.hasOwnProperty.call(updateData, "phone")) {
    updateData.phone = String(updateData.phone || "").trim();

    if (!updateData.phone) {
      throw { statusCode: 400, message: "Phone cannot be empty." };
    }
  }

  if (Object.prototype.hasOwnProperty.call(updateData, "experience")) {
    updateData.experience = Number(updateData.experience);

    if (!Number.isFinite(updateData.experience) || updateData.experience < 0) {
      throw { statusCode: 400, message: "Invalid experience value." };
    }
  }

  if (Object.prototype.hasOwnProperty.call(updateData, "serviceCategory")) {
    if (!Array.isArray(updateData.serviceCategory)) {
      throw {
        statusCode: 400,
        message: "serviceCategory must be an array.",
      };
    }

    updateData.serviceCategory = [...updateData.serviceCategory];
  }

  const updatedWorker = await Worker.findByIdAndUpdate(
    workerId,
    { $set: updateData },
    {
      new: true,
      runValidators: true,
    }
  ).populate("serviceCategory");

  if (!updatedWorker) {
    throw { statusCode: 404, message: "Worker not found." };
  }

  return updatedWorker;
}

// =====================================================
// KYC
// =====================================================

async function updateKYC(workerId, documents) {
  if (!workerId) {
    throw { statusCode: 400, message: "Worker ID is required." };
  }

  documents = documents || {};

  const kycDocuments = {
    aadhaar: documents.aadhaar || "",
    pan: documents.pan || "",
    certificate: documents.certificate || "",
  };

  const worker = await Worker.findByIdAndUpdate(
    workerId,
    {
      $set: {
        kycDocuments,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!worker) {
    throw { statusCode: 404, message: "Worker not found." };
  }

  return worker;
}

// =====================================================
// AVAILABILITY
// =====================================================

async function updateAvailability(workerId, status) {
  if (!workerId) {
    throw { statusCode: 400, message: "Worker ID is required." };
  }

  if (!["ON", "OFF"].includes(status)) {
    throw {
      statusCode: 400,
      message: "Availability must be ON or OFF.",
    };
  }

  const worker = await Worker.findById(workerId);

  if (!worker) {
    throw { statusCode: 404, message: "Worker not found." };
  }

  // Worker can always switch OFF.
  if (status === "OFF") {
    worker.availabilityStatus = "OFF";
    await worker.save();
    return worker;
  }

  // Only admin-approved workers can go online.
  if (worker.status !== "approved") {
    throw {
      statusCode: 403,
      message: "Admin approval is required before going online.",
    };
  }

  // Profile and KYC must be complete.
  if (!isWorkerProfileComplete(worker)) {
    throw {
      statusCode: 400,
      message:
        "Please complete your profile, services and KYC before going online.",
    };
  }

  worker.availabilityStatus = "ON";
  await worker.save();

  return worker;
}

// =====================================================
// SERVICES
// =====================================================

async function getServices() {
  return await Service.find({
    status: "active",
  });
}

// =====================================================
// SELECT SERVICES
// =====================================================

async function selectServices(workerId, services) {
  if (!workerId) {
    throw { statusCode: 400, message: "Worker ID is required." };
  }

  if (!Array.isArray(services)) {
    throw { statusCode: 400, message: "Services must be an array." };
  }

  const updatedWorker = await Worker.findByIdAndUpdate(
    workerId,
    {
      $set: {
        serviceCategory: services,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!updatedWorker) {
    throw { statusCode: 404, message: "Worker not found." };
  }

  return updatedWorker;
}

// =====================================================
// UPDATE LOCATION
// =====================================================

async function updateLocation(workerId, coordinates) {
  if (!workerId) {
    throw { statusCode: 400, message: "Worker ID is required." };
  }

  if (!Array.isArray(coordinates) || coordinates.length !== 2) {
    throw {
      statusCode: 400,
      message: "Location coordinates must be [longitude, latitude].",
    };
  }

  const longitude = Number(coordinates[0]);
  const latitude = Number(coordinates[1]);

  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    throw {
      statusCode: 400,
      message: "Invalid location coordinates.",
    };
  }

  if (
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    throw {
      statusCode: 400,
      message: "Invalid latitude or longitude.",
    };
  }

  const updatedWorker = await Worker.findByIdAndUpdate(
    workerId,
    {
      $set: {
        location: {
          type: "Point",
          coordinates: [longitude, latitude],
        },
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!updatedWorker) {
    throw { statusCode: 404, message: "Worker not found." };
  }

  return updatedWorker;
}

// =====================================================
// EXPORT
// =====================================================

module.exports = {
  registerWorker,
  loginWorker,
  getProfile,
  updateProfile,
  updateKYC,
  updateAvailability,
  getServices,
  selectServices,
  updateLocation,
  isWorkerProfileComplete,
};
