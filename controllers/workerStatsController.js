
const Worker = require("../models/Worker");
const Booking = require("../models/Booking");

// =====================================================
// GET WORKER PERFORMANCE STATISTICS
// GET /api/workers/stats
// =====================================================

exports.getWorkerStats = async (req, res) => {
  try {
    const workerId =
      req.user?._id ||
      req.user?.id ||
      req.user?.workerId;

    if (!workerId) {
      return res.status(401).json({
        status: "error",
        message: "Worker authentication required.",
      });
    }

    // ================================================
    // FIND WORKER
    // ================================================

    const worker = await Worker.findById(workerId)
      .select("rating totalReviews");

    if (!worker) {
      return res.status(404).json({
        status: "error",
        message: "Worker not found.",
      });
    }

    // ================================================
    // CALCULATE REAL BOOKING STATISTICS
    // ================================================

    const result = await Booking.aggregate([
      {
        $match: {
          workerId: worker._id,
        },
      },
      {
        $group: {
          _id: null,

          // Cancelled and rejected bookings excluded.
          totalJobs: {
            $sum: {
              $cond: [
                {
                  $not: [
                    {
                      $in: [
                        "$bookingStatus",
                        ["cancelled", "rejected"],
                      ],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },

          completedJobs: {
            $sum: {
              $cond: [
                { $eq: ["$bookingStatus", "completed"] },
                1,
                0,
              ],
            },
          },

          activeJobs: {
            $sum: {
              $cond: [
                {
                  $in: [
                    "$bookingStatus",
                    ["accepted", "started"],
                  ],
                },
                1,
                0,
              ],
            },
          },

          paidCompletedJobs: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$bookingStatus", "completed"] },
                    { $eq: ["$paymentStatus", "paid"] },
                  ],
                },
                1,
                0,
              ],
            },
          },

          pendingPaymentJobs: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$bookingStatus", "completed"] },
                    { $eq: ["$paymentStatus", "pending"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    const stats = result[0] || {
      totalJobs: 0,
      completedJobs: 0,
      activeJobs: 0,
      paidCompletedJobs: 0,
      pendingPaymentJobs: 0,
    };

    // ================================================
    // RESPONSE
    // ================================================

    return res.status(200).json({
      status: "success",
      data: {
        totalJobs: stats.totalJobs || 0,
        completedJobs: stats.completedJobs || 0,
        activeJobs: stats.activeJobs || 0,
        paidCompletedJobs: stats.paidCompletedJobs || 0,
        pendingPaymentJobs: stats.pendingPaymentJobs || 0,
        rating: Number(worker.rating) || 0,
        totalReviews: Number(worker.totalReviews) || 0,
      },
    });
  } catch (error) {
    console.error("GET WORKER STATS ERROR:", error);

    return res.status(500).json({
      status: "error",
      message: "Failed to fetch worker statistics.",
      error: error.message,
    });
  }
};
