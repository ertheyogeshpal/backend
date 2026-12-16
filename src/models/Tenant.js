const mongoose = require('mongoose');

const SUBSCRIPTION_STATUSES = ['ACTIVE', 'EXPIRED', 'TRIAL', 'SUSPENDED'];

const tenantSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      unique: true
    },
    ownerName: {
      type: String,
      required: [true, 'Owner name is required'],
      trim: true
    },
    email: {
      type: String,
      required: [true, 'Business email is required'],
      trim: true,
      lowercase: true
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true
    },
    address: {
      type: String,
      trim: true,
      default: ''
    },
    logoUrl: {
      type: String,
      default: ''
    },
    // Tenant Subscription Information
    subscription: {
      plan: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SubscriptionPlan',
        default: null
      },
      planName: {
        type: String,
        default: 'Free Trial'
      },
      status: {
        type: String,
        enum: SUBSCRIPTION_STATUSES,
        default: 'ACTIVE'
      },
      startDate: {
        type: Date,
        default: Date.now
      },
      endDate: {
        type: Date,
        default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30-day default
      },
      maxUsers: {
        type: Number,
        default: 5
      },
      maxLeads: {
        type: Number,
        default: 0 // 0 = unlimited leads across all plans
      }
    },
    // Dynamic Pipeline Settings: Configurable Lead Statuses & Discussion Outcomes
    pipelineSettings: {
      leadStatuses: [
        {
          name: { type: String, required: true },
          label: { type: String, required: true },
          category: {
            type: String,
            enum: ['PENDING', 'FOLLOW_UP', 'CLOSED_WON', 'CLOSED_LOST'],
            default: 'FOLLOW_UP'
          },
          color: { type: String, default: '#4f46e5' },
          isDefault: { type: Boolean, default: false }
        }
      ],
      callOutcomes: [
        {
          name: { type: String, required: true }
        }
      ]
    },
    // Master Services & Products Catalog configured by Admin
    services: [
      {
        name: { type: String, required: true, trim: true },
        description: { type: String, default: '' },
        price: { type: Number, default: 0 }
      }
    ],
    // UPI AutoPay / Recurring Subscription Mandate
    isAutoPayEnabled: {
      type: Boolean,
      default: false
    },
    autoPayStatus: {
      type: String,
      enum: ['NONE', 'ACTIVE', 'CANCELLED', 'PAYMENT_FAILED'],
      default: 'NONE'
    },
    razorpaySubscriptionId: {
      type: String,
      default: null
    },
    autoPayAmount: {
      type: Number,
      default: 0
    },
    autoPayCycle: {
      type: String,
      default: ''
    },
    autoPayFailureReason: {
      type: String,
      default: ''
    },
    lastTransactionRef: {
      type: String,
      default: null
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true }
  }
);

// Virtual to check if subscription is currently valid
tenantSchema.virtual('isSubscriptionActive').get(function () {
  if (this.subscription.status !== 'ACTIVE' && this.subscription.status !== 'TRIAL') {
    return false;
  }
  if (this.subscription.endDate && new Date(this.subscription.endDate) < new Date()) {
    return false;
  }
  return true;
});

const Tenant = mongoose.model('Tenant', tenantSchema);

module.exports = {
  Tenant,
  SUBSCRIPTION_STATUSES
};
