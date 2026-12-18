const mongoose = require('mongoose');

const subscriptionPlanSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
      unique: true
    },
    code: {
      type: String,
      required: [true, 'Plan code is required'],
      uppercase: true,
      trim: true,
      unique: true
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    mrp: {
      type: Number,
      default: 0,
      min: [0, 'MRP cannot be negative']
    },
    price: {
      type: Number,
      required: [true, 'Plan selling price is required'],
      min: [0, 'Price cannot be negative']
    },
    billingCycle: {
      type: String,
      enum: ['MONTHLY', 'YEARLY', 'HOURLY', 'CUSTOM'],
      default: 'MONTHLY'
    },
    durationDays: {
      type: Number,
      required: [true, 'Duration in days is required'],
      default: 30
    },
    maxUsers: {
      type: Number,
      required: [true, 'Maximum allowed CRM members (seats) is required'],
      default: 5
    },
    // Leads are unlimited across all plans
    maxLeads: {
      type: Number,
      default: 0
    },
    features: {
      type: [String],
      default: []
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    }
  },
  {
    timestamps: true
  }
);

const SubscriptionPlan = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);

module.exports = SubscriptionPlan;
