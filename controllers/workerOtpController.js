const jwt = require("jsonwebtoken");

const Worker = require("../models/Worker");
const otpService = require("../services/otpService");
const smsGatewayService = require("../services/smsGatewayService");

// ============================================
// GENERATE WORKER TOKEN
// ============================================

function generateWorkerToken(worker) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured.");
  }

  if (!worker || !worker._id) {
    throw new Error("Invalid Worker account.");
  }

  return jwt.sign(
    {
      id: worker._id,
      role: "worker",
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    }
  );
}

// ============================================
// PHONE NUMBER FORMATS
// ============================================

function getPhoneFormats(phone) {
  const digits = String(phone || "").replace(/\D/g, "");

  let mobile = digits;

  if (digits.length === 12 && digits.startsWith("91")) {
    mobile = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    mobile = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(mobile)) {
    const error = new Error("Invalid Indian mobile number.");
    error.statusCode = 400;
    throw error;
  }

  return {
    canonical: `+91${mobile}`,
    variants: [
      mobile,
      `+91${mobile}`,
      `91${mobile}`,
      `0${mobile}`,
    ],
  };
}

// ============================================
// FIND EXISTING WORKER
// ============================================

async function findExistingWorker(phone) {
  const { variants } = getPhoneFormats(phone);

  // Use the native MongoDB collection so that
  // Mongoose phone setters do not change the query.
  const workers = await Worker.collection
    .find({
      phone: { $in: variants },
    })
    .toArray();

  if (workers.length === 0) {
    return null;
  }

  // Do not bypass blocked or rejected accounts
  // by selecting another duplicate profile.
  const restricted = workers.find((worker) =>
    ["blocked", "rejected"].includes(
      String(worker.status || "").toLowerCase()
    )
  );

  if (restricted) {
    const error = new Error(
      "Your Worker account is not allowed to login. Please contact admin."
    );

    error.statusCode = 403;
    throw error;
  }

  // Prefer the original approved Worker profile
  // over an accidentally created pending profile.
  const approvedWorkers = workers.filter(
    (worker) =>
      String(worker.status || "").toLowerCase() === "approved"
  );

  if (approvedWorkers.length > 1) {
    const error = new Error(
      "Multiple approved Worker profiles found. Please contact admin."
    );

    error.statusCode = 409;
    throw error;
  }

  if (approvedWorkers.length === 1) {
    return approvedWorkers[0];
  }

  if (workers.length > 1) {
    const error = new Error(
      "Multiple Worker profiles found. Please contact admin."
    );

    error.statusCode = 409;
    throw error;
  }

  return workers[0];
}

// ============================================
// SEND WORKER OTP
// ============================================

exports.sendWorkerOTP = async (req, res) => {
  try {
    const { canonical } = getPhoneFormats(req.body.phone);

    const phone = otpService.normalizePhone(canonical);

    if (!phone) {
      return res.status(400).json({
        status: "error",
        message: "Valid mobile number is required.",
      });
    }

    // Check existing Worker account.
    // Do not create a Worker while sending OTP.
    await findExistingWorker(phone);

    const otpResult = await otpService.createAndSaveOTP(
      phone,
      "worker"
    );

    if (!otpResult || !otpResult.otp || !otpResult.phone) {
      throw new Error("Unable to generate Worker OTP.");
    }

    const smsResult = await smsGatewayService.sendSMS(
      otpResult.phone,
      `Your Vani Systems Worker login OTP is ${otpResult.otp}. Valid for 5 minutes. Do not share it with anyone.`
    );

    console.log(
      "Worker OTP SMS Gateway Status:",
      smsResult?.state || "Accepted"
    );

    return res.status(200).json({
      status: "success",
      message: "Worker OTP sent successfully.",
    });
  } catch (error) {
    console.error("Worker Send OTP Error:", error.message);

    return res.status(error.statusCode || 500).json({
      status: "error",
      message: error.message || "Unable to send Worker OTP.",
    });
  }
};

// ============================================
// VERIFY WORKER OTP
// ============================================

exports.verifyWorkerOTP = async (req, res) => {
  try {
    const { canonical } = getPhoneFormats(req.body.phone);

    const phone = otpService.normalizePhone(canonical);
    const otp = req.body.otp;

    if (!phone || !otp) {
      return res.status(400).json({
        status: "error",
        message: "Phone number and OTP are required.",
      });
    }

    // STEP 1: Verify OTP first.
    await otpService.verifyOTP(phone, "worker", otp);

    // STEP 2: Search for an existing Worker.
    let worker = await findExistingWorker(phone);

    if (worker) {
      console.log(
        "Existing Worker login. ID:",
        worker._id.toString()
      );
    } else {
      // STEP 3: Create only if no account exists.
      // The canonical phone must have a unique index.
      try {
        worker = await Worker.findOneAndUpdate(
          { phone: canonical },
          {
            $setOnInsert: {
              name: "",
              phone: canonical,
              status: "pending",
              availabilityStatus: "OFF",
              serviceCategory: [],
              experience: 0,
              kycDocuments: {
                aadhaar: "",
                pan: "",
                certificate: "",
              },
              location: {
                type: "Point",
                coordinates: [0, 0],
              },
              role: "worker",
            },
          },
          {
            new: true,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
          }
        );
      } catch (error) {
        // Another simultaneous login may have created
        // the same account. Search again.
        if (error.code !== 11000) {
          throw error;
        }

        worker = await findExistingWorker(phone);

        if (!worker) {
          throw error;
        }
      }

      console.log(
        "Worker registration or existing account ID:",
        worker._id.toString()
      );
    }

    if (!worker) {
      throw new Error("Worker account could not be loaded.");
    }

    // STEP 4: Check account status.
    const status = String(worker.status || "").toLowerCase();

    if (["blocked", "rejected"].includes(status)) {
      return res.status(403).json({
        status: "error",
        message: "Your Worker account is not allowed to login.",
      });
    }

    // STEP 5: Generate token with the same Worker ID.
    const token = generateWorkerToken(worker);

    return res.status(200).json({
      status: "success",
      message: "Worker login successful.",
      token,
      worker: {
        id: worker._id,
        name: worker.name,
        phone: worker.phone,
        status: worker.status,
        availabilityStatus: worker.availabilityStatus,
        role: "worker",
      },
    });
  } catch (error) {
    console.error("Worker Verify OTP Error:", error.message);

    return res.status(error.statusCode || 500).json({
      status: "error",
      message: error.message || "Worker OTP verification failed.",
    });
  }
};