
const crypto = require("crypto");
const Otp = require("../models/Otp");

const OTP_EXPIRY_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 30;

function normalizePhone(phone) {
  let value = String(phone || "").replace(/[\s-]/g, "");

  if (/^\d{10}$/.test(value)) {
    value = "+91" + value;
  } else if (/^91\d{10}$/.test(value)) {
    value = "+" + value;
  }

  if (!/^\+91\d{10}$/.test(value)) {
    throw new Error(
      "Please enter a valid Indian mobile number."
    );
  }

  return value;
}

function generateOTP() {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashOTP(phone, role, otp) {
  const secret = process.env.OTP_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "OTP_SECRET must be configured with at least 32 characters."
    );
  }

  return crypto
    .createHmac("sha256", secret)
    .update(`${phone}:${role}:${otp}`)
    .digest("hex");
}

async function createAndSaveOTP(phone, role) {
  const normalizedPhone = normalizePhone(phone);

  if (!["customer", "worker"].includes(role)) {
    throw new Error("Invalid OTP role.");
  }

  const existingOtp = await Otp.findOne({
    phone: normalizedPhone,
    role,
  });

  if (existingOtp) {
    const secondsPassed =
      (Date.now() - existingOtp.lastSentAt.getTime()) / 1000;

    if (secondsPassed < OTP_RESEND_SECONDS) {
      throw new Error(
        `Please wait ${Math.ceil(
          OTP_RESEND_SECONDS - secondsPassed
        )} seconds before requesting another OTP.`
      );
    }
  }

  const otp = generateOTP();

  const otpHash = hashOTP(
    normalizedPhone,
    role,
    otp
  );

  const expiresAt = new Date(
    Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000
  );

  await Otp.findOneAndUpdate(
    {
      phone: normalizedPhone,
      role,
    },
    {
      $set: {
        otpHash,
        expiresAt,
        attempts: 0,
        lastSentAt: new Date(),
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    }
  );

  return {
    phone: normalizedPhone,
    otp,
  };
}

async function verifyOTP(phone, role, enteredOTP) {
  const normalizedPhone = normalizePhone(phone);

  if (!/^\d{6}$/.test(String(enteredOTP || ""))) {
    throw new Error("Please enter a valid 6-digit OTP.");
  }

  const otpRecord = await Otp.findOne({
    phone: normalizedPhone,
    role,
  });

  if (!otpRecord) {
    throw new Error("OTP not found. Please request a new OTP.");
  }

  if (otpRecord.expiresAt <= new Date()) {
    await Otp.deleteOne({ _id: otpRecord._id });

    throw new Error("OTP expired. Please request a new OTP.");
  }

  if (otpRecord.attempts >= OTP_MAX_ATTEMPTS) {
    await Otp.deleteOne({ _id: otpRecord._id });

    throw new Error("Too many incorrect attempts. Request a new OTP.");
  }

  const enteredHash = hashOTP(
    normalizedPhone,
    role,
    String(enteredOTP)
  );

  const savedBuffer = Buffer.from(otpRecord.otpHash, "hex");
  const enteredBuffer = Buffer.from(enteredHash, "hex");

  const isValid =
    savedBuffer.length === enteredBuffer.length &&
    crypto.timingSafeEqual(savedBuffer, enteredBuffer);

  if (!isValid) {
    otpRecord.attempts += 1;
    await otpRecord.save();

    throw new Error("Incorrect OTP.");
  }

  await Otp.deleteOne({ _id: otpRecord._id });

  return normalizedPhone;
}

module.exports = {
  normalizePhone,
  createAndSaveOTP,
  verifyOTP,
};
