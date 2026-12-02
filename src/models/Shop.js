const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

/**
 * Supported Business Categories for Shopkeepers & Vendors
 */
const BUSINESS_CATEGORIES = [
  'Grocery & Kirana',
  'Supermarket & Mart',
  'Electronics & Electricals',
  'Clothing & Apparel',
  'Pharmacy & Healthcare',
  'Restaurant, Cafe & Bakery',
  'Hardware & Sanitary',
  'Stationery & Books',
  'Wholesale & Distribution',
  'Automobile & Spare Parts',
  'Jewelry & Accessories',
  'General Store',
  'Other'
];

/**
 * Shop Schema definition for Multi-Tenant CRM.
 * Each document represents an independent tenant (Shop/Store).
 */
const shopSchema = new mongoose.Schema(
  {
    shopName: {
      type: String,
      required: [true, 'Shop name is required'],
      trim: true,
      minlength: [2, 'Shop name must be at least 2 characters'],
      maxlength: [100, 'Shop name cannot exceed 100 characters']
    },
    ownerName: {
      type: String,
      required: [true, 'Owner name is required'],
      trim: true,
      minlength: [2, 'Owner name must be at least 2 characters'],
      maxlength: [100, 'Owner name cannot exceed 100 characters']
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      unique: true,
      trim: true,
      index: true,
      match: [/^[0-9]{10}$/, 'Please provide a valid 10-digit mobile number']
    },
    pin: {
      type: String,
      required: [true, 'PIN/Password is required'],
      minlength: [4, 'PIN must be at least 4 digits'],
      select: false // Never return hashed PIN in query projections by default
    },
    upiId: {
      type: String,
      trim: true,
      lowercase: true,
      match: [
        /^[\w.-]+@[\w.-]+$/,
        'Please provide a valid UPI ID (e.g. shopname@okhdfcbank, mobile@paytm)'
      ],
      default: null
    },
    businessCategory: {
      type: String,
      required: [true, 'Business category is required'],
      enum: {
        values: BUSINESS_CATEGORIES,
        message: 'Category `{VALUE}` is not supported. Choose from allowed categories.'
      },
      trim: true
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        // Strip sensitive fields when serializing to JSON
        delete ret.pin;
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.pin;
        delete ret.__v;
        return ret;
      }
    }
  }
);

/**
 * Mongoose Pre-save Hook:
 * Automatically hashes the 4-6 digit PIN or password prior to saving
 * if the pin field has been modified or newly created.
 */
shopSchema.pre('save', async function (next) {
  if (!this.isModified('pin')) {
    return next();
  }

  try {
    const saltRounds = 10;
    const salt = await bcrypt.genSalt(saltRounds);
    this.pin = await bcrypt.hash(this.pin, salt);
    next();
  } catch (error) {
    next(error);
  }
});

/**
 * Compares an entered plain-text PIN/password with the hashed PIN in the database.
 * @param {string} enteredPin - The plain text PIN provided by the user
 * @returns {Promise<boolean>} True if match, false otherwise
 */
shopSchema.methods.matchPin = async function (enteredPin) {
  if (!enteredPin || !this.pin) return false;
  return await bcrypt.compare(String(enteredPin), this.pin);
};

const Shop = mongoose.model('Shop', shopSchema);

module.exports = {
  Shop,
  BUSINESS_CATEGORIES
};
