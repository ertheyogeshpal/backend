const { Shop } = require('../models/Shop');
const AppError = require('../utils/appError');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * @desc    Get current tenant's shop details (Tenant-isolated)
 * @route   GET /api/v1/shops/profile
 * @access  Private (Requires protect + tenantMiddleware)
 */
const getShopProfile = async (req, res, next) => {
  try {
    // req.shopId is verified by tenantMiddleware
    // Using req.scopedQuery guarantees cross-shop queries are blocked
    const shop = await Shop.findOne(req.scopedQuery({ _id: req.shopId }));

    if (!shop) {
      return next(new AppError('Shop profile not found.', 404));
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Shop profile details retrieved successfully.',
      data: {
        shop
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update current tenant's shop details
 * @route   PUT /api/v1/shops/profile
 * @access  Private (Requires protect + tenantMiddleware)
 */
const updateShopProfile = async (req, res, next) => {
  try {
    const { shopName, ownerName, upiId, businessCategory } = req.body;

    const updateFields = {};
    if (shopName) updateFields.shopName = shopName;
    if (ownerName) updateFields.ownerName = ownerName;
    if (upiId !== undefined) updateFields.upiId = upiId ? upiId.toLowerCase() : null;
    if (businessCategory) updateFields.businessCategory = businessCategory;

    // Strictly scoped to req.shopId - impossible to update another shop
    const updatedShop = await Shop.findOneAndUpdate(
      req.scopedQuery({ _id: req.shopId }),
      { $set: updateFields },
      { new: true, runValidators: true }
    );

    if (!updatedShop) {
      return next(new AppError('Shop not found or update unauthorized.', 404));
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Shop profile updated successfully.',
      data: {
        shop: updatedShop
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getShopProfile,
  updateShopProfile
};
