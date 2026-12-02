const AppError = require('../utils/appError');

/**
 * Handles Mongoose Invalid ObjectId CastError (e.g., /api/v1/resource/invalid-id)
 */
const handleCastErrorDB = (err) => {
  const message = `Invalid resource identifier: ${err.value}`;
  return new AppError(message, 400);
};

/**
 * Handles Mongoose duplicate key error (code 11000)
 */
const handleDuplicateFieldsDB = (err) => {
  let message = 'Duplicate field value entered.';
  if (err.keyValue) {
    const keys = Object.keys(err.keyValue);
    const field = keys[0];
    const value = err.keyValue[field];
    if (field === 'phone') {
      message = `A shop is already registered with mobile number: ${value}`;
    } else {
      message = `Duplicate value for field '${field}': ${value}. Please use another value.`;
    }
  }
  return new AppError(message, 409);
};

/**
 * Handles Mongoose schema validation errors
 */
const handleValidationErrorDB = (err) => {
  const errors = Object.values(err.errors).map((el) => ({
    field: el.path,
    message: el.message
  }));
  const message = 'Validation error occurred on document';
  return new AppError(message, 400, errors);
};

/**
 * Handles JWT verification errors
 */
const handleJWTError = () =>
  new AppError('Invalid token signature. Please log in again.', 401);

/**
 * Handles JWT expiration errors
 */
const handleJWTExpiredError = () =>
  new AppError('Your token has expired. Please log in again to renew your session.', 401);

/**
 * Formats errors for Development environment (detailed stack traces)
 */
const sendErrorDev = (err, res) => {
  res.status(err.statusCode).json({
    success: false,
    status: err.status,
    message: err.message,
    errors: err.errors || null,
    stack: err.stack,
    error: err
  });
};

/**
 * Formats errors for Production environment (sanitized, user-friendly)
 */
const sendErrorProd = (err, res) => {
  // Operational, trusted error: send message to client
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      status: err.status,
      message: err.message,
      errors: err.errors || null
    });
  }

  // Programming or unknown external error: don't leak details
  console.error('[CRITICAL UNHANDLED ERROR]:', err);

  return res.status(500).json({
    success: false,
    status: 'error',
    message: 'An internal server error occurred. Please try again later.'
  });
};

/**
 * Global Error Handling Middleware
 */
const errorHandler = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  if (process.env.NODE_ENV === 'development') {
    sendErrorDev(err, res);
  } else {
    let error = Object.assign(err);
    error.message = err.message;

    if (error.name === 'CastError') error = handleCastErrorDB(error);
    if (error.code === 11000) error = handleDuplicateFieldsDB(error);
    if (error.name === 'ValidationError') error = handleValidationErrorDB(error);
    if (error.name === 'JsonWebTokenError') error = handleJWTError();
    if (error.name === 'TokenExpiredError') error = handleJWTExpiredError();

    sendErrorProd(error, res);
  }
};

/**
 * 404 Not Found Middleware for unhandled routes
 */
const notFound = (req, res, next) => {
  next(new AppError(`Cannot ${req.method} ${req.originalUrl} - Route not found`, 404));
};

module.exports = {
  errorHandler,
  notFound
};
