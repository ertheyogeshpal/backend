const express = require('express');
const router = express.Router();
const {
  getShopProfile,
  updateShopProfile
} = require('../controllers/shopController');
const { protect } = require('../middleware/authMiddleware');
const tenantMiddleware = require('../middleware/tenantMiddleware');

// All routes here require authentication AND tenant isolation
router.use(protect);
router.use(tenantMiddleware);

/**
 * @route   GET /api/v1/shops/profile
 * @desc    Get current tenant's shop profile
 * @access  Private (Shopkeeper tenant)
 */
router.get('/profile', getShopProfile);

/**
 * @route   PUT /api/v1/shops/profile
 * @desc    Update current tenant's shop profile
 * @access  Private (Shopkeeper tenant)
 */
router.put('/profile', updateShopProfile);

module.exports = router;
