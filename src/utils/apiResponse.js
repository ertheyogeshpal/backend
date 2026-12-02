/**
 * Standardized API Response utilities for consistent JSON output across all endpoints.
 */

/**
 * Sends a successful JSON response.
 * @param {import('express').Response} res - Express response object
 * @param {object} options
 * @param {number} [options.statusCode=200] - HTTP Status Code
 * @param {string} [options.message='Success'] - Response message
 * @param {any} [options.data=null] - Payload to return
 * @param {object} [options.meta=null] - Pagination or query metadata
 */
const sendSuccess = (res, { statusCode = 200, message = 'Success', data = null, meta = null }) => {
  const payload = {
    success: true,
    message,
    data
  };

  if (meta) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
};

module.exports = {
  sendSuccess
};
