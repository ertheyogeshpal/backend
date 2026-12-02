const jwt = require('jsonwebtoken');
const { User } = require('../models/User');
const { Tenant } = require('../models/Tenant');
const AppError = require('../utils/appError');

/**
 * Authentication Middleware:
 * Verifies JWT token and attaches authenticated user and tenant context to req.user.
 */
const protect = async (req, res, next) => {
  try {
    let token;

    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith('Bearer')
    ) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return next(
        new AppError('Authentication required. Please provide a Bearer token.', 401)
      );
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'crm_secret_key_default');

    if (!decoded || !decoded.userId) {
      return next(new AppError('Invalid token signature or expired payload.', 401));
    }

    const currentUser = await User.findById(decoded.userId).populate('tenantId');

    if (!currentUser) {
      return next(new AppError('The user associated with this token no longer exists.', 401));
    }

    if (!currentUser.isActive) {
      return next(new AppError('Your account has been deactivated. Contact your CRM administrator.', 403));
    }

    // Attach user to request
    req.user = currentUser;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return next(new AppError('Invalid token. Please log in again.', 401));
    }
    if (error.name === 'TokenExpiredError') {
      return next(new AppError('Your session has expired. Please log in again.', 401));
    }
    next(error);
  }
};

/**
 * Role-Based Access Control (RBAC) Guard:
 * Restricts access to specified roles.
 * Usage: authorize('SUPER_ADMIN') or authorize('CRM_ADMIN', 'CRM_USER')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access forbidden: You do not have permission to perform this action. Required: [${roles.join(', ')}]`,
          403
        )
      );
    }
    next();
  };
};

module.exports = {
  protect,
  authorize
};
