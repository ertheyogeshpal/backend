/**
 * Custom Operational Application Error class for controlled error throwing.
 * Distinguishes known operational errors from unexpected programming bugs.
 */
class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message
   * @param {number} statusCode - HTTP Status code (e.g., 400, 401, 403, 404, 409, 500)
   * @param {Array|object} [errors=null] - Optional detailed validation or field-level errors
   */
  constructor(message, statusCode = 500, errors = null) {
    super(message);

    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true;
    this.errors = errors;

    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
