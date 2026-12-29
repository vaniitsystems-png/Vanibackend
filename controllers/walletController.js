const mongoose = require("mongoose");
const Wallet = require("../models/Wallet");
const PaymentRequest = require("../models/WalletPaymentRequest");

// ============================================================
// COMMON HELPERS
// ============================================================

const getUserId = (req) => req.user?._id || req.user?.id;

const fail = (res, status, message) =>
  res.status(status).json({
    success: false,
    message,
  });

// ============================================================
// ENSURE WALLET EXISTS
// ============================================================

const ensureWallet = async (userId) => {
  try {
    await Wallet.updateOne(
      { userId },
      {
        $setOnInsert: {
          balancePaise: 0,
          transactions: [],
        },
      },
      { upsert: true }
    );
  } catch (error) {
    // Another request may have created the wallet concurrently.
    if (error.code !== 11000) throw error;
  }
};

// ============================================================
// CREDIT WALLET ONLY ONCE
// ============================================================

// Credit and transaction entry happen in one atomic wallet update.
// Retrying the same reference cannot add money twice.

const creditOnce = async (userId, amountPaise, reference, reason) => {
  await ensureWallet(userId);

  return Wallet.findOneAndUpdate(
    {
      userId,
      "transactions.reference": { $ne: reference },
    },
    {
      $inc: {
        balancePaise: amountPaise,
      },
      $push: {
        transactions: {
          reference,
          type: "CREDIT",
          amountPaise,
          reason,
        },
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

// ============================================================
// CUSTOMER: GET MY WALLET
// ============================================================

exports.getMyWallet = async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return fail(res, 401, "Login required");
    }

    await ensureWallet(userId);

    const wallet = await Wallet.findOne({ userId });

    return res.json({
      success: true,
      balancePaise: wallet.balancePaise,
      transactions: [...wallet.transactions].reverse(),
    });
  } catch (error) {
    console.error("getMyWallet:", error);

    return fail(res, 500, "Unable to load wallet");
  }
};

// ============================================================
// ADMIN: CREDIT REWARD
// ============================================================

exports.creditReward = async (req, res) => {
  try {
    const {
      userId,
      amountPaise,
      reference,
      reason,
    } = req.body;

    if (
      !mongoose.isValidObjectId(userId) ||
      !Number.isSafeInteger(amountPaise) ||
      amountPaise <= 0 ||
      amountPaise > 1000000 ||
      typeof reference !== "string" ||
      !reference.trim() ||
      typeof reason !== "string" ||
      !reason.trim()
    ) {
      return fail(
        res,
        400,
        "Valid user, amount, reference and reason required"
      );
    }

    const wallet = await creditOnce(
      userId,
      amountPaise,
      `REWARD:${reference.trim()}`,
      reason.trim()
    );

    if (!wallet) {
      return fail(res, 409, "Reward already credited");
    }

    return res.json({
      success: true,
      balancePaise: wallet.balancePaise,
      message: "Reward credited",
    });
  } catch (error) {
    console.error("creditReward:", error);

    return fail(res, 500, "Unable to credit reward");
  }
};

// ============================================================
// CUSTOMER: SUBMIT PAYMENT REQUEST
// ============================================================

exports.submitPayment = async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return fail(res, 401, "Login required");
    }

    const { amountPaise, utr } = req.body;

    const normalized =
      typeof utr === "string"
        ? utr.trim().toUpperCase()
        : "";

    if (
      !Number.isSafeInteger(amountPaise) ||
      amountPaise < 100 ||
      amountPaise > 1000000
    ) {
      return fail(
        res,
        400,
        "Amount must be between ₹1 and ₹10,000"
      );
    }

    if (!/^[A-Z0-9]{8,40}$/.test(normalized)) {
      return fail(
        res,
        400,
        "Enter a valid UTR / transaction reference"
      );
    }

    const request = await PaymentRequest.create({
      userId,
      amountPaise,
      utr: normalized,
    });

    return res.status(201).json({
      success: true,
      message: "Payment submitted for admin verification",
      request,
    });
  } catch (error) {
    if (error.code === 11000) {
      return fail(
        res,
        409,
        "This UTR has already been submitted"
      );
    }

    console.error("submitPayment:", error);

    return fail(res, 500, "Unable to submit payment");
  }
};

// ============================================================
// CUSTOMER: GET MY PAYMENT HISTORY
// ============================================================

exports.getMyPayments = async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return fail(res, 401, "Login required");
    }

    const requests = await PaymentRequest.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50);

    return res.json({
      success: true,
      requests,
    });
  } catch (error) {
    console.error("getMyPayments:", error);

    return fail(res, 500, "Unable to load payment requests");
  }
};

// ============================================================
// ADMIN: GET ALL PAYMENT REQUESTS
// ============================================================

// IMPORTANT:
// Previously this function returned only PENDING requests.
// Now it returns ALL requests so that the Admin panel can show:
// ALL, PENDING, APPROVED and REJECTED.
//
// Existing export name is preserved so the current route
// does not need to be changed.

exports.getPendingPayments = async (req, res) => {
  try {
    const requests = await PaymentRequest.find({})
      .sort({ createdAt: -1 })
      .limit(500);

    return res.json({
      success: true,
      requests,
    });
  } catch (error) {
    console.error("getPendingPayments:", error);

    return fail(res, 500, "Unable to load payment requests");
  }
};

// ============================================================
// ADMIN: APPROVE PAYMENT
// ============================================================

// Only approve after checking the actual bank/UPI receipt.
// Wallet credit is protected against duplicate credit using UTR.

exports.approvePayment = async (req, res) => {
  try {
    const adminId = getUserId(req);

    if (!adminId) {
      return fail(res, 401, "Login required");
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return fail(res, 400, "Invalid request ID");
    }

    const request = await PaymentRequest.findById(req.params.id);

    if (!request) {
      return fail(res, 404, "Payment request not found");
    }

    // Already approved: do not credit again.
    if (request.status === "APPROVED") {
      return res.json({
        success: true,
        message: "Already approved",
        request,
      });
    }

    // Do not process rejected or other non-pending requests.
    if (request.status !== "PENDING") {
      return fail(
        res,
        409,
        `Cannot approve payment with status ${request.status}`
      );
    }

    const reference = `UPI:${request.utr}`;

    const wallet = await creditOnce(
      request.userId,
      request.amountPaise,
      reference,
      `UPI top-up: ${request.utr}`
    );

    // If an earlier approval credited the wallet but failed before
    // updating the request, a retry completes the status update.
    if (!wallet) {
      const existing = await Wallet.findOne({
        userId: request.userId,
        transactions: {
          $elemMatch: {
            reference,
            type: "CREDIT",
            amountPaise: request.amountPaise,
          },
        },
      });

      if (!existing) {
        return fail(
          res,
          409,
          "Credit conflict; check wallet"
        );
      }
    }

    const approved = await PaymentRequest.findOneAndUpdate(
      {
        _id: request._id,
        status: "PENDING",
      },
      {
        $set: {
          status: "APPROVED",
          approvedBy: adminId,
          approvedAt: new Date(),
        },
      },
      {
        new: true,
      }
    );

    return res.json({
      success: true,
      message: "Payment approved and wallet credited",
      request:
        approved ||
        await PaymentRequest.findById(request._id),
    });
  } catch (error) {
    console.error("approvePayment:", error);

    return fail(
      res,
      500,
      "Unable to approve payment; retry safely"
    );
  }
};
