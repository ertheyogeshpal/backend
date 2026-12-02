const mongoose = require('mongoose');
const AppError = require('../utils/appError');
const { Tenant } = require('../models/Tenant');

/**
 * Tenant Scoping & Isolation Middleware:
 * Guarantees that CRM_ADMIN and CRM_USER can only view/modify records
 * that strictly belong to their tenantId.
 */
const tenantMiddleware = async (req, res, next) => {
  try {
    // SuperAdmin bypasses tenant restriction for platform-wide operations
    if (req.user && req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    if (!req.user || !req.user.tenantId) {
      return next(new AppError('Access denied: Tenant association missing from user profile.', 403));
    }

    const tenantId = req.user.tenantId._id || req.user.tenantId;

    if (!mongoose.Types.ObjectId.isValid(tenantId)) {
      return next(new AppError('Invalid tenant identifier.', 400));
    }

    // Verify tenant exists and is active
    const tenant = req.user.tenantId._id
      ? req.user.tenantId
      : await Tenant.findById(tenantId);

    if (!tenant) {
      return next(new AppError('Associated business tenant not found.', 404));
    }

    if (!tenant.isActive) {
      return next(new AppError('Your organization account has been suspended. Please contact support.', 403));
    }

    // Attach tenantId and tenant helpers
    req.tenant = tenant;
    req.tenantId = tenant._id;
    req.tenantFilter = { tenantId: tenant._id };

    // Prevent cross-tenant parameter injection
    if (req.body && typeof req.body === 'object') {
      delete req.body.tenantId;
      req.body.tenantId = tenant._id;
    }

    if (req.query && typeof req.query === 'object') {
      delete req.query.tenantId;
    }

    // Helper to scope queries
    req.scopedQuery = (query = {}) => ({
      ...query,
      tenantId: tenant._id
    });

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = tenantMiddleware;
