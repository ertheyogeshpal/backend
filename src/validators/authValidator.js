const { body } = require('express-validator');
const { BUSINESS_CATEGORIES } = require('../models/Shop');

/**
 * Validation rules for Shopkeeper Registration.
 * Validates shopName, ownerName, phone (10-digit), pin (4-6 digits), upiId, businessCategory.
 */
const registerValidationRules = [
  body('shopName')
    .trim()
    .notEmpty()
    .withMessage('Shop name is required')
    .isLength({ min: 2, max: 100 })
    .withMessage('Shop name must be between 2 and 100 characters'),

  body('ownerName')
    .trim()
    .notEmpty()
    .withMessage('Owner name is required')
    .isLength({ min: 2, max: 100 })
    .withMessage('Owner name must be between 2 and 100 characters'),

  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .matches(/^[0-9]{10}$/)
    .withMessage('Phone number must be a valid 10-digit mobile number (e.g. 9876543210)'),

  body('pin')
    .trim()
    .notEmpty()
    .withMessage('PIN/Password is required')
    .matches(/^\d{4,6}$/)
    .withMessage('PIN must be a 4 to 6 digit numeric code (e.g. 1234 or 123456)'),

  body('upiId')
    .optional({ checkFalsy: true })
    .trim()
    .toLowerCase()
    .matches(/^[\w.-]+@[\w.-]+$/)
    .withMessage('Invalid UPI ID format (e.g. merchant@okhdfcbank)'),

  body('businessCategory')
    .trim()
    .notEmpty()
    .withMessage('Business category is required')
    .isIn(BUSINESS_CATEGORIES)
    .withMessage(`Invalid business category. Choose from: ${BUSINESS_CATEGORIES.join(', ')}`)
];

/**
 * Validation rules for Shopkeeper Login.
 * Validates phone and pin.
 */
const loginValidationRules = [
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .matches(/^[0-9]{10}$/)
    .withMessage('Phone number must be a valid 10-digit mobile number'),

  body('pin')
    .trim()
    .notEmpty()
    .withMessage('PIN is required')
    .matches(/^\d{4,6}$/)
    .withMessage('PIN must be a 4 to 6 digit numeric code')
];

module.exports = {
  registerValidationRules,
  loginValidationRules
};
