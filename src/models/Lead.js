const mongoose = require('mongoose');

const LEAD_STATUSES = ['PENDING', 'FOLLOW_UP', 'CLOSED_WON', 'CLOSED_LOST'];

const leadActivitySchema = new mongoose.Schema({
  action: {
    type: String,
    required: true
  },
  performedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  performedByName: {
    type: String,
    default: 'System'
  },
  performedByRole: {
    type: String,
    default: ''
  },
  message: {
    type: String,
    default: ''
  },
  callOutcome: {
    type: String,
    default: ''
  },
  followUpDate: {
    type: Date,
    default: null
  },
  details: {
    type: String,
    default: ''
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
});

/**
 * Simplified Lead Schema:
 * Stores basic client information: Name, Mobile, Email, Service Required
 * along with CRM workflow fields (Status, Assigned Agent, Follow-up date & History).
 */
const leadSchema = new mongoose.Schema(
  {
    // Mandatory Tenant reference for strict multi-tenancy
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant ID is required'],
      index: true
    },
    // 1. Client Name
    name: {
      type: String,
      required: [true, 'Client name is required'],
      trim: true
    },
    // 2. Client Mobile Number
    mobile: {
      type: String,
      required: [true, 'Client mobile number is required'],
      trim: true
    },
    // Also alias `phone` to `mobile` for smooth API compatibility
    phone: {
      type: String,
      trim: true
    },
    // 3. Client Email
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: ''
    },
    // 4. Service Required
    serviceRequired: {
      type: String,
      required: [true, 'Service required is required'],
      trim: true
    },
    // CRM Pipeline Status: Can be standard or custom dynamic status configured by Admin
    status: {
      type: String,
      default: 'PENDING',
      index: true
    },
    // Telecaller / Agent assignment
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    assignedAt: {
      type: Date,
      default: null
    },
    followUpDate: {
      type: Date,
      default: null,
      index: true
    },
    notes: {
      type: String,
      default: ''
    },
    // Interaction & Call Audit Trail
    activities: [leadActivitySchema]
  },
  {
    timestamps: true
  }
);

// Pre-save hook: sync phone with mobile
leadSchema.pre('save', function (next) {
  if (this.mobile && !this.phone) {
    this.phone = this.mobile;
  } else if (this.phone && !this.mobile) {
    this.mobile = this.phone;
  }
  next();
});

// Indexes for fast multi-tenant querying
leadSchema.index({ tenantId: 1, status: 1 });
leadSchema.index({ tenantId: 1, assignedTo: 1 });
leadSchema.index({ tenantId: 1, followUpDate: 1 });

const Lead = mongoose.model('Lead', leadSchema);

module.exports = {
  Lead,
  LEAD_STATUSES
};
