const { User } = require('../models/User');
const { Tenant } = require('../models/Tenant');
const generateToken = require('../utils/generateToken');
const AppError = require('../utils/appError');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * Unified Login for all CRM roles (SUPER_ADMIN, CRM_ADMIN, CRM_USER)
 * @route POST /api/v1/auth/login
 * @access Public
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return next(new AppError('Please provide both email and password.', 400));
    }

    const user = await User.findOne({ email: email.toLowerCase() })
      .select('+password')
      .populate('tenantId');

    if (!user) {
      return next(new AppError('Invalid email or password.', 401));
    }

    if (!user.isActive) {
      return next(new AppError('Your account has been deactivated. Please contact your administrator.', 403));
    }

    // Check if tenant is active (for CRM_ADMIN and CRM_USER)
    if (user.role !== 'SUPER_ADMIN' && user.tenantId && !user.tenantId.isActive) {
      return next(new AppError('Your company account has been suspended. Please contact support.', 403));
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return next(new AppError('Invalid email or password.', 401));
    }

    // Update lastLogin
    user.lastLogin = new Date();
    await user.save({ validateBeforeSave: false });

    const token = generateToken({
      userId: user._id,
      role: user.role,
      tenantId: user.tenantId ? user.tenantId._id : null
    });

    const userObj = user.toJSON();

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Login successful',
      data: {
        user: userObj,
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Current Authenticated User & Tenant Info
 * @route GET /api/v1/auth/me
 * @access Private
 */
const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('tenantId');

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Profile retrieved successfully',
      data: {
        user
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update Profile (Name, Phone, Designation)
 * @route PUT /api/v1/auth/profile
 * @access Private
 */
const updateProfile = async (req, res, next) => {
  try {
    const { name, phone, designation } = req.body;

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        ...(name && { name }),
        ...(phone && { phone }),
        ...(designation && { designation })
      },
      { new: true, runValidators: true }
    ).populate('tenantId');

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Profile updated successfully',
      data: {
        user: updatedUser
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Change Password
 * @route PUT /api/v1/auth/change-password
 * @access Private
 */
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return next(new AppError('Please provide both current and new password.', 400));
    }

    if (newPassword.length < 6) {
      return next(new AppError('New password must be at least 6 characters long.', 400));
    }

    const user = await User.findById(req.user._id).select('+password');

    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return next(new AppError('Current password is incorrect.', 400));
    }

    user.password = newPassword;
    await user.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Password changed successfully'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  login,
  getMe,
  updateProfile,
  changePassword
};
