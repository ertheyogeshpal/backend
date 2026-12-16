const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
// const rateLimit = require('express-rate-limit');

const apiRouter = require('./routes');
const { errorHandler, notFound } = require('./middleware/errorMiddleware');

const app = express();

// 1. HTTP Security Headers with Helmet
app.use(helmet());

// 2. Cross-Origin Resource Sharing (CORS) Configuration
const corsOptions = {
  origin: (origin, callback) => {
    const allowedOrigins = (process.env.CORS_ORIGIN || '*')
      .split(',')
      .map((item) => item.trim());

    // Allow requests with no origin (e.g. mobile apps, curl, Postman) or matched origin
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS error: Origin '${origin}' is not authorized.`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));

// 3. HTTP Request Logging in Development
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// 4. Rate Limiting (Prevents Brute Force and DoS attacks)
// const generalLimiter = rateLimit({
//   windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000, // 15 minutes
//   max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100, // Limit each IP to 100 requests per window
//   standardHeaders: true,
//   legacyHeaders: false,
//   message: {
//     success: false,
//     status: 'fail',
//     message: 'Too many requests from this IP, please try again after 15 minutes.'
//   }
// });
// app.use('/api', generalLimiter);

// 5. Body Parsers with payload size caps (25MB for bulk 10,000+ leads import + rawBody for Razorpay webhooks)
app.use(express.json({
  limit: '25mb',
  verify: (req, res, buf) => {
    if (req.originalUrl && req.originalUrl.includes('/webhooks/razorpay')) {
      req.rawBody = buf;
    }
  }
}));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// 6. Mount API Version 1 Router
app.use('/api/v1', apiRouter);

// Root route
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Welcome to Multi-Tenant SaaS CRM API (SuperAdmin, CRM Admin, CRM User)',
    docs: '/api/v1/health',
    version: '2.0.0'
  });
});

// 7. Handle 404 for undefined routes
app.use(notFound);

// 8. Global Centralized Error Handling Middleware
app.use(errorHandler);

module.exports = app;
