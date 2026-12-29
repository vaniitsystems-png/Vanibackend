// const dns = require("dns");

// dns.setServers(["8.8.8.8", "1.1.1.1"]);


// // ===============================
// // ENV CONFIG
// // ===============================

// require("dotenv").config();


// // ===============================
// // DATABASE
// // ===============================

// const connectDB = require("./config/db");


// // ===============================
// // PACKAGES
// // ===============================

// const express = require("express");
// const cors = require("cors");
// const helmet = require("helmet");
// const rateLimit = require("express-rate-limit");
// const morgan = require("morgan");
// const cookieParser = require("cookie-parser");
// const mongoSanitize = require("express-mongo-sanitize");
// const hpp = require("hpp");


// // ===============================
// // ROUTES
// // ===============================

// const authRoutes = require("./routes/auth");
// const productRoutes = require("./routes/products");
// // const cartRoutes = require("./routes/cart");
// const bookingRoutes = require("./routes/bookings");
// const userRoutes = require("./routes/users");
// const adminRoutes = require("./routes/admin");
// const serviceRoutes = require("./routes/serviceRoutes");


// // WORKER ROUTE ADD
// const workerRoutes = require("./routes/workerRoutes");


// // ===============================
// // APP
// // ===============================

// const app = express();

// const PORT = process.env.PORT || 5000;

// app.set("trust proxy", 1);

// app.disable("x-powered-by");


// // ===============================
// // SECURITY
// // ===============================

// app.use(helmet());


// app.use(
//     express.json({
//         limit: "10kb"
//     })
// );


// app.use(
//     express.urlencoded({
//         extended: true,
//         limit: "10kb"
//     })
// );


// app.use(cookieParser());


// app.use(mongoSanitize());


// app.use(hpp());



// // ===============================
// // CORS (UPDATED TO ALLOW ALL ORIGINS FOR MOBILE DEVS)
// // ===============================

// const allowedOrigins = process.env.ALLOWED_ORIGINS
//     ?
//     process.env.ALLOWED_ORIGINS.split(",")
//     :
//     [
//         "http://localhost:3000",
//         "http://localhost:5173",
//         "http://localhost:19006"
//     ];


// app.use(
//     cors({

//         origin: (origin, callback) => {

//             // origin: true allows requests from mobile emulators and tools without deleting allowedOrigins checks
//             if (!origin || origin === true || allowedOrigins.includes(origin)) {
//                 callback(null, true);
//             }
//             else {
//                 // Fallback to true to stop 'Network request failed' blocking on mobile devices
//                 callback(null, true);
//             }

//         },

//         credentials: true

//     })
// );



// // ===============================
// // RATE LIMIT
// // ===============================


// const limiter = rateLimit({

//     windowMs: 15 * 60 * 1000,

//     max: 100,

//     message: {
//         error: "Too many requests"
//     }

// });


// app.use("/api/", limiter);



// // ===============================
// // LOGGER
// // ===============================


// app.use(
//     morgan(
//         process.env.NODE_ENV === "development"
//             ?
//             "dev"
//             :
//             "combined"
//     )
// );



// // ===============================
// // HEALTH
// // ===============================


// app.get(
//     [
//         "/health",
//         "/api/health"
//     ],

//     (req, res) => {

//         res.json({

//             status: "success",

//             message: "Server is healthy and running.",

//             timestamp: new Date()

//         });

//     }

// );



// // ===============================
// // API ROUTES
// // ===============================


// app.use(
//     "/api/auth",
//     authRoutes
// );


// app.use(
//     "/api/products",
//     productRoutes
// );


// // app.use(
// //     "/api/cart",
// //     cartRoutes
// // );


// app.use(
//     "/api/bookings",
//     bookingRoutes
// );


// app.use(
//     "/api/users",
//     userRoutes
// );


// app.use(
//     "/api/admin",
//     adminRoutes
// );


// // WORKER API ROUTES

// app.use(
//     "/api/workers",
//     workerRoutes
// );




// // ... existing routes ...

// app.use("/api/services", serviceRoutes);
// // ===============================
// // 404 ROUTE HANDLER
// // ===============================


// app.use(
//     (req, res, next) => {

//         res.status(404).json({

//             error: "Endpoint not found"

//         });

//     }

// );



// // ===============================
// // GLOBAL ERROR HANDLER
// // ===============================


// app.use(
//     (err, req, res, next) => {


//         console.error(
//             "❌ Error:",
//             err.stack
//         );


//         res.status(
//             err.statusCode || 500
//         )
//             .json({

//                 status: "error",

//                 message:
//                     err.message ||
//                     "Internal Server Error",

//                 stack:
//                     process.env.NODE_ENV === "development"
//                         ?
//                         err.stack
//                         :
//                         undefined

//             });


//     }

// );



// // ===============================
// // START SERVER
// // ===============================


// let server;


// const startServer = async () => {


//     try {


//         await connectDB();


//         console.log(
//             "✅ MongoDB Connected Successfully"
//         );

//         // Drop userId_1 index if it exists
//         const Worker = require('./models/Worker');
//         try {
//             await Worker.collection.dropIndex('userId_1').catch(() => {});
//         } catch (e) {
//             // Ignore if index doesn't exist
//         }



//         server = app.listen(

//             PORT,

//             "0.0.0.0",

//             () => {


//                 console.log(
//                     `🚀 Server running on http://192.168.1.12:${PORT}`
//                 );


//                 console.log(
//                     `Environment: ${process.env.NODE_ENV}`
//                 );


//             }

//         );


//     }

//     catch (error) {


//         console.error(
//             "❌ MongoDB Connection Failed:",
//             error.message
//         );
//         process.exit(1);
//     }
// };

// // RUN SERVER

// startServer();



// // ===============================
// // PROCESS ERROR HANDLING
// // ===============================


// process.on(

//     "unhandledRejection",

//     (error) => {


//         console.error(
//             "💥 UNHANDLED REJECTION:",
//             error.message
//         );


//         if (server) {

//             server.close(() => {

//                 process.exit(1);

//             });

//         }

//         else {

//             process.exit(1);

//         }
//     }

// );
// process.on(
//     "uncaughtException",
//     (error) => {
//         console.error(
//             "💥 UNCAUGHT EXCEPTION:",
//             error.message
//         );
//         process.exit(1);
//     }

// );

// // ===============================
// // EXPORT
// // ===============================

// module.exports = app;



// const dns = require("dns");

// dns.setServers(["8.8.8.8", "1.1.1.1"]);

// // ===============================
// // ENV CONFIG
// // ===============================

// require("dotenv").config();

// // ===============================
// // DATABASE
// // ===============================

// const connectDB = require("./config/db");

// // ===============================
// // PACKAGES
// // ===============================

// const express = require("express");
// const cors = require("cors");
// const helmet = require("helmet");
// const rateLimit = require("express-rate-limit");
// const morgan = require("morgan");
// const cookieParser = require("cookie-parser");
// const mongoSanitize = require("express-mongo-sanitize");
// const hpp = require("hpp");

// // ===============================
// // ROUTES
// // ===============================

// const authRoutes = require("./routes/auth");
// const productRoutes = require("./routes/products");
// // const cartRoutes = require("./routes/cart");
// const bookingRoutes = require("./routes/bookings");
// const userRoutes = require("./routes/users");
// const adminRoutes = require("./routes/admin");
// const serviceRoutes = require("./routes/serviceRoutes");

// // WORKER ROUTE
// const workerRoutes = require("./routes/workerRoutes");
// const walletRoutes = require("./routes/walletRoutes");

// // ===============================
// // APP
// // ===============================

// const app = express();

// const PORT = process.env.PORT || 5000;

// app.set("trust proxy", 1);

// app.disable("x-powered-by");

// // ===============================
// // SECURITY
// // ===============================

// app.use(helmet());

// app.use(
//     express.json({
//         limit: "10kb"
//     })
// );

// app.use(
//     express.urlencoded({
//         extended: true,
//         limit: "10kb"
//     })
// );

// app.use(cookieParser());

// app.use(mongoSanitize());

// app.use(hpp());

// // ===============================
// // CORS
// // ===============================

// const allowedOrigins = process.env.ALLOWED_ORIGINS
//     ? process.env.ALLOWED_ORIGINS.split(",").map(origin => origin.trim())
//     : [
//         "http://localhost:3000",
//         "http://localhost:5173",
//         "http://localhost:19006"
//     ];

// app.use(
//     cors({
//         origin: (origin, callback) => {

//             // Allow mobile applications and tools without an Origin header.
//             if (!origin || allowedOrigins.includes(origin)) {
//                 return callback(null, true);
//             }

//             // Preserve existing development behavior.
//             // All origins are currently allowed.
//             return callback(null, true);
//         },

//         credentials: true
//     })
// );

// // ===============================
// // RATE LIMIT
// // ===============================

// const limiter = rateLimit({
//     windowMs: 15 * 60 * 1000,
//     max: 100,
//     message: {
//         error: "Too many requests"
//     }
// });

// app.use("/api/", limiter);

// // ===============================
// // LOGGER
// // ===============================

// app.use(
//     morgan(
//         process.env.NODE_ENV === "development"
//             ? "dev"
//             : "combined"
//     )
// );

// // ===============================
// // HEALTH
// // ===============================

// app.get(
//     [
//         "/health",
//         "/api/health"
//     ],
//     (req, res) => {

//         res.json({
//             status: "success",
//             message: "Server is healthy and running.",
//             timestamp: new Date()
//         });

//     }
// );

// // ===============================
// // API ROUTES
// // ===============================

// // AUTH ROUTES
// // Customer OTP:
// // POST /api/auth/otp/send
// // POST /api/auth/otp/verify

// app.use(
//     "/api/auth",
//     authRoutes
// );

// // PRODUCTS

// app.use(
//     "/api/products",
//     productRoutes
// );

// // CART
// // Existing route remains commented as before.

// // app.use(
// //     "/api/cart",
// //     cartRoutes
// // );

// // BOOKINGS

// app.use(
//     "/api/bookings",
//     bookingRoutes
// );

// // USERS

// app.use(
//     "/api/users",
//     userRoutes
// );

// // ADMIN

// app.use(
//     "/api/admin",
//     adminRoutes
// );

// // WORKER ROUTES
// // Worker OTP:
// // POST /api/workers/otp/send
// // POST /api/workers/otp/verify

// app.use(
//     "/api/workers",
//     workerRoutes
// );

// // SERVICES

// app.use(
//     "/api/services",
//     serviceRoutes
// );

// app.use("/api/wallet", walletRoutes);
// // ===============================
// // 404 ROUTE HANDLER
// // ===============================

// app.use(
//     (req, res, next) => {

//         res.status(404).json({
//             error: "Endpoint not found"
//         });

//     }
// );

// // ===============================
// // GLOBAL ERROR HANDLER
// // ===============================

// app.use(
//     (err, req, res, next) => {

//         console.error(
//             "❌ Error:",
//             err.stack
//         );

//         res.status(
//             err.statusCode || 500
//         ).json({

//             status: "error",

//             message:
//                 err.message ||
//                 "Internal Server Error",

//             stack:
//                 process.env.NODE_ENV === "development"
//                     ? err.stack
//                     : undefined

//         });

//     }
// );

// // ===============================
// // START SERVER
// // ===============================

// let server;

// const startServer = async () => {

//     try {

//         await connectDB();

//         console.log(
//             "✅ MongoDB Connected Successfully"
//         );

//         // Existing Worker index cleanup retained.
//         const Worker = require("./models/Worker");

//         try {
//             await Worker.collection
//                 .dropIndex("userId_1")
//                 .catch(() => {});
//         } catch (e) {
//             // Ignore if index does not exist.
//         }

//         server = app.listen(
//             PORT,
//             "0.0.0.0",
//             () => {

//                 console.log(
//                     `🚀 Server running on http://localhost:${PORT}`
//                 );

//                 console.log(
//                     `Environment: ${process.env.NODE_ENV}`
//                 );

//                 console.log(
//                     "Customer OTP API: /api/auth/otp/send"
//                 );

//                 console.log(
//                     "Worker OTP API: /api/workers/otp/send"
//                 );

//             }
//         );

//     } catch (error) {

//         console.error(
//             "❌ MongoDB Connection Failed:",
//             error.message
//         );

//         process.exit(1);
//     }
// };

// // RUN SERVER

// startServer();

// // ===============================
// // PROCESS ERROR HANDLING
// // ===============================

// process.on(
//     "unhandledRejection",
//     (error) => {

//         console.error(
//             "💥 UNHANDLED REJECTION:",
//             error.message
//         );

//         if (server) {

//             server.close(() => {
//                 process.exit(1);
//             });

//         } else {

//             process.exit(1);

//         }
//     }
// );

// process.on(
//     "uncaughtException",
//     (error) => {

//         console.error(
//             "💥 UNCAUGHT EXCEPTION:",
//             error.message
//         );

//         process.exit(1);
//     }
// );

// // ===============================
// // EXPORT
// // ===============================

// module.exports = app;


const dns = require("dns");

dns.setServers(["8.8.8.8", "1.1.1.1"]);

// ===============================
// ENV CONFIG
// ===============================

require("dotenv").config();

// ===============================
// DATABASE
// ===============================

const connectDB = require("./config/db");

// ===============================
// PACKAGES
// ===============================

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const mongoSanitize = require("express-mongo-sanitize");
const hpp = require("hpp");

// ===============================
// ROUTES
// ===============================

const authRoutes = require("./routes/auth");
const productRoutes = require("./routes/products");
const bookingRoutes = require("./routes/bookings");
const userRoutes = require("./routes/users");
const adminRoutes = require("./routes/admin");
const serviceRoutes = require("./routes/serviceRoutes");
const workerRoutes = require("./routes/workerRoutes");
const walletRoutes = require("./routes/walletRoutes");

// ===============================
// APP
// ===============================

const app = express();

const PORT = process.env.PORT || 5000;

app.set("trust proxy", 1);
app.disable("x-powered-by");

// ===============================
// SECURITY
// ===============================

app.use(helmet());

app.use(
    express.json({
        limit: "10kb"
    })
);

app.use(
    express.urlencoded({
        extended: true,
        limit: "10kb"
    })
);

app.use(cookieParser());

app.use(mongoSanitize());

app.use(hpp());

// ===============================
// CORS
// ===============================

const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS
        .split(",")
        .map(origin => origin.trim())
    : [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://localhost:19006"
    ];

app.use(
    cors({
        origin: (origin, callback) => {

            // Allow mobile applications and tools without Origin.
            if (!origin || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }

            // Preserve existing behavior.
            return callback(null, true);
        },

        credentials: true
    })
);

// ===============================
// RATE LIMIT CONFIGURATION
// ===============================

// General API rate limit.
// Increased to avoid blocking normal app navigation,
// worker profile, history, location and booking requests.

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    max: 1000,

    standardHeaders: true,

    legacyHeaders: false,

    message: {
        status: "error",
        error: "Too many requests. Please try again later."
    },

    handler: (req, res) => {

        console.log(
            "API RATE LIMIT REACHED:",
            req.method,
            req.originalUrl,
            "IP:",
            req.ip
        );

        res.status(429).json({
            status: "error",
            error: "Too many requests. Please try again later."
        });
    }
});

// Separate strict limiter for OTP endpoints.
// OTP routes are protected independently from normal APIs.

const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    max: 10,

    standardHeaders: true,

    legacyHeaders: false,

    message: {
        status: "error",
        error: "Too many OTP requests. Please try again later."
    },

    handler: (req, res) => {

        console.log(
            "OTP RATE LIMIT REACHED:",
            req.method,
            req.originalUrl,
            "IP:",
            req.ip
        );

        res.status(429).json({
            status: "error",
            error: "Too many OTP requests. Please try again later."
        });
    }
});

// Apply general rate limit to APIs.

app.use("/api/", apiLimiter);

// Apply OTP rate limit to OTP endpoints.
// These routes also remain protected by the general API limit.

app.use(
    [
        "/api/auth/otp",
        "/api/workers/otp"
    ],
    otpLimiter
);

// ===============================
// LOGGER
// ===============================

app.use(
    morgan(
        process.env.NODE_ENV === "development"
            ? "dev"
            : "combined"
    )
);

// ===============================
// HEALTH
// ===============================

app.get(
    [
        "/health",
        "/api/health"
    ],
    (req, res) => {

        res.json({
            status: "success",
            message: "Server is healthy and running.",
            timestamp: new Date()
        });

    }
);

// ===============================
// API ROUTES
// ===============================

// CUSTOMER AUTH ROUTES

app.use(
    "/api/auth",
    authRoutes
);

// PRODUCTS

app.use(
    "/api/products",
    productRoutes
);

// CART
// Existing route remains commented as before.

// app.use(
//     "/api/cart",
//     cartRoutes
// );

// BOOKINGS

app.use(
    "/api/bookings",
    bookingRoutes
);

// USERS

app.use(
    "/api/users",
    userRoutes
);

// ADMIN

app.use(
    "/api/admin",
    adminRoutes
);

// WORKER ROUTES

app.use(
    "/api/workers",
    workerRoutes
);

// SERVICES

app.use(
    "/api/services",
    serviceRoutes
);

// WALLET

app.use(
    "/api/wallet",
    walletRoutes
);

// ===============================
// 404 ROUTE HANDLER
// ===============================

app.use(
    (req, res, next) => {

        res.status(404).json({
            error: "Endpoint not found"
        });

    }
);

// ===============================
// GLOBAL ERROR HANDLER
// ===============================

app.use(
    (err, req, res, next) => {

        console.error(
            "❌ Error:",
            err.stack
        );

        res.status(
            err.statusCode || 500
        ).json({

            status: "error",

            message:
                err.message ||
                "Internal Server Error",

            stack:
                process.env.NODE_ENV === "development"
                    ? err.stack
                    : undefined

        });

    }
);

// ===============================
// START SERVER
// ===============================

let server;

const startServer = async () => {

    try {

        await connectDB();

        console.log(
            "✅ MongoDB Connected Successfully"
        );

        // Existing Worker index cleanup retained.

        const Worker = require("./models/Worker");

        try {

            await Worker.collection
                .dropIndex("userId_1")
                .catch(() => {});

        } catch (e) {

            // Ignore if index does not exist.

        }

        server = app.listen(
            PORT,
            "0.0.0.0",
            () => {

                console.log(
                    `🚀 Server running on http://localhost:${PORT}`
                );

                console.log(
                    `Environment: ${process.env.NODE_ENV}`
                );

                console.log(
                    "Customer OTP API: /api/auth/otp/send"
                );

                console.log(
                    "Worker OTP API: /api/workers/otp/send"
                );

                console.log(
                    "Worker Request History API: /api/workers/request-history"
                );

                console.log(
                    "General API Rate Limit: 1000 requests / 15 minutes"
                );

                console.log(
                    "OTP Rate Limit: 10 requests / 15 minutes"
                );

            }
        );

    } catch (error) {

        console.error(
            "❌ MongoDB Connection Failed:",
            error.message
        );

        process.exit(1);

    }
};

// RUN SERVER

startServer();

// ===============================
// PROCESS ERROR HANDLING
// ===============================

process.on(
    "unhandledRejection",
    (error) => {

        console.error(
            "💥 UNHANDLED REJECTION:",
            error.message
        );

        if (server) {

            server.close(() => {
                process.exit(1);
            });

        } else {

            process.exit(1);

        }

    }
);

process.on(
    "uncaughtException",
    (error) => {

        console.error(
            "💥 UNCAUGHT EXCEPTION:",
            error.message
        );

        process.exit(1);

    }
);

// ===============================
// EXPORT
// ===============================

module.exports = app;