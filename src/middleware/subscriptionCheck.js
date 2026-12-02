const { User } = require('../models/User');
const { Lead } = require('../models/Lead');
const AppError = require('../utils/appError');

/**
 * Validates whether the tenant has an active subscription.
 */
const requireActiveSubscription = (req, res, next) => {
  // SuperAdmin bypasses
  if (req.user && req.user.role === 'SUPER_ADMIN') {
    return next();
  }

  const tenant = req.tenant;
  if (!tenant || !tenant.subscription) {
    return next(new AppError('No subscription found for your organization.', 403));
  }

  const { status, endDate } = tenant.subscription;

  if (status !== 'ACTIVE' && status !== 'TRIAL') {
    return next(
      new AppError(
        `Your subscription is currently ${status}. Please renew your subscription to perform this action.`,
        403
      )
    );
  }

  if (endDate && new Date(endDate) < new Date()) {
    return next(
      new AppError(
        'Your subscription has expired. Please upgrade or renew your plan to continue.',
        403
      )
    );
  }

  next();
};

/**
 * Validates user limit against tenant subscription before creating a new user.
 */
const checkUserLimit = async (req, res, next) => {
  try {
    if (req.user && req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    const tenant = req.tenant;
    const maxUsers = (tenant.subscription && tenant.subscription.maxUsers) || 5;

    const currentUsersCount = await User.countDocuments({
      tenantId: req.tenantId,
      role: 'CRM_USER'
    });

    if (currentUsersCount >= maxUsers) {
      return next(
        new AppError(
          `User limit reached: Your current plan allows up to ${maxUsers} CRM Users. Upgrade your subscription to add more team members.`,
          403
        )
      );
    }

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Lead limits are now removed - all subscription plans have UNLIMITED leads.
 * This middleware is kept as a pass-through for backwards compatibility.
 */
const checkLeadLimit = (req, res, next) => {
  next();
};

module.exports = {
  requireActiveSubscription,
  checkUserLimit,
  checkLeadLimit
};
