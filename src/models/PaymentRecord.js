const mongoose = require('mongoose');

const paymentRecordSchema = new mongoose.Schema(
  {
    tenant: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', default: null, index: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null },
    businessName: { type: String, trim: true, default: '' },
    ownerName: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    type: {
      type: String,
      enum: ['PLAN_PURCHASE', 'AUTOPAY_VERIFICATION', 'AUTOPAY_RENEWAL'],
      default: 'PLAN_PURCHASE'
    },
    status: {
      type: String,
      enum: ['SUCCESS', 'FAILED', 'PENDING'],
      default: 'SUCCESS'
    },
    amount: { type: Number, default: 0 },
    currency: { type: String, default: 'INR' },
    paymentMethod: { type: String, trim: true, default: 'RAZORPAY' },
    planName: { type: String, trim: true, default: '' },
    cycleLabel: { type: String, trim: true, default: '' },
    razorpayPaymentId: { type: String, trim: true, default: '' },
    razorpayOrderId: { type: String, trim: true, default: '' },
    razorpaySubscriptionId: { type: String, trim: true, default: '' },
    verifiedVia: { type: String, trim: true, default: 'SIGNATURE' },
    notes: { type: String, trim: true, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('PaymentRecord', paymentRecordSchema);
