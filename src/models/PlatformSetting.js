const mongoose = require('mongoose');

const platformSettingSchema = new mongoose.Schema(
  {
    // Singleton key
    key: {
      type: String,
      default: 'GLOBAL_CONFIG',
      unique: true
    },
    // Dynamic Support Contacts (Managed by SuperAdmin)
    supportPhone: {
      type: String,
      default: '+91 98765 43210'
    },
    supportWhatsApp: {
      type: String,
      default: '+91 98765 43210'
    },
    supportEmail: {
      type: String,
      default: 'support@DigiCRM.in'
    },
    emergencyPhone: {
      type: String,
      default: '+91 98111 22233'
    },
    supportHours: {
      type: String,
      default: 'Monday – Saturday: 9:30 AM – 7:00 PM IST'
    },
    supportAddress: {
      type: String,
      default: 'DigiCRM HQ, Cyber City, Sector 62, Noida, NCR, India - 201309'
    },
    supportNotice: {
      type: String,
      default: 'Our technical support team is active and ready to assist you. Average response time is under 15 minutes during working hours.'
    },
    faqs: [
      {
        question: { type: String, required: true },
        answer: { type: String, required: true },
        category: { type: String, default: 'General' }
      }
    ]
  },
  {
    timestamps: true
  }
);

const PlatformSetting = mongoose.model('PlatformSetting', platformSettingSchema);

module.exports = PlatformSetting;
