const { validationResult } = require('express-validator');
const AppError = require('../utils/appError');

/**
 * Middleware that inspects express-validator validation results.
 * If errors exist, it formats them into a clean array and delegates to the global error handler.
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    const formattedErrors = errors.array().map((err) => ({
      field: err.path || err.param,
      message: err.msg,
      value: err.value
    }));

    return next(new AppError('Input validation failed', 400, formattedErrors));
  }

  next();
};

module.exports = validate;
