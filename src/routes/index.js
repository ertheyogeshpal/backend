const express = require('express');
const router = express.Router();

const authRoutes = require('./authRoutes');
const superAdminRoutes = require('./superAdminRoutes');
const adminRoutes = require('./adminRoutes');
const userRoutes = require('./userRoutes');

// Health Check
router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Multi-Tenant CRM API is healthy and running',
    timestamp: new Date().toISOString(),
    uptime: `${Math.floor(process.uptime())}s`
  });
});

// Public Demo Request Endpoint (No Auth Required - Name & Mobile only)
router.post('/public/demo-request', async (req, res, next) => {
  try {
    const DemoRequest = require('../models/DemoRequest');
    const { name, email, phone, companyName, notes } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ success: false, message: 'Name and mobile number are required.' });
    }
    const demo = await DemoRequest.create({
      name: String(name).trim(),
      email: String(email || '').trim().toLowerCase(),
      phone: String(phone).trim(),
      companyName: String(companyName || '').trim(),
      notes: String(notes || '').trim()
    });
    return res.status(201).json({
      success: true,
      message: 'Demo request submitted! Our team will contact you shortly.',
      data: { demo }
    });
  } catch (err) {
    next(err);
  }
});

// Public Active Subscription Plans & Support Contact
router.get('/public/plans', async (req, res, next) => {
  try {
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const PlatformSetting = require('../models/PlatformSetting');
    const plans = await SubscriptionPlan.find({ isActive: true }).sort({ price: 1 });
    const setting = await PlatformSetting.findOne({ key: 'SUPPORT_CONFIG' });
    return res.status(200).json({
      success: true,
      data: {
        plans,
        supportContact: {
          phone: setting?.supportPhone || '+91 98765 43210',
          whatsapp: setting?.supportWhatsapp || '+91 98765 43210'
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// Public Direct Website Purchase with Razorpay
router.post('/public/purchase/create-order', async (req, res, next) => {
  try {
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const { User } = require('../models/User');
    const { planId, email, name, phone, companyName } = req.body;

    if (!planId || !email || !phone || !name || !companyName) {
      return res.status(400).json({ success: false, message: 'All fields (Plan, Name, Company, Email, Mobile) are required.' });
    }

    const existingUser = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists. Please login.' });
    }

    const plan = await SubscriptionPlan.findOne({ _id: planId, isActive: true });
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Selected plan not found or inactive.' });
    }

    const Razorpay = require('razorpay');
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const amountInPaise = Math.round(Number(plan.price) * 100);
    const order = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt: `web_${Date.now()}`,
      notes: { planId: plan._id.toString(), email: String(email).trim().toLowerCase() }
    });

    return res.status(200).json({
      success: true,
      data: {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        plan
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/public/purchase/verify-payment', async (req, res, next) => {
  try {
    const crypto = require('crypto');
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const { Tenant } = require('../models/Tenant');
    const { User } = require('../models/User');

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      name,
      email,
      phone,
      companyName,
      password
    } = req.body;

    const generatedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (generatedSignature !== razorpay_signature) {
      return res.status(400).json({ success: false, message: 'Payment verification failed.' });
    }

    const plan = await SubscriptionPlan.findById(planId);
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found.' });
    }

    const startDate = new Date();
    const durationDays = plan.billingCycle === 'YEARLY' ? 365 : (plan.durationDays || 30);
    const endDate = new Date(startDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

    const tenant = await Tenant.create({
      companyName: String(companyName).trim(),
      email: String(email).trim().toLowerCase(),
      phone: String(phone).trim(),
      isActive: true,
      subscription: {
        plan: plan._id,
        planName: plan.name,
        planCode: plan.code,
        status: 'ACTIVE',
        startDate,
        endDate,
        durationDays,
        maxUsers: plan.maxUsers || 5,
        maxLeads: plan.maxLeads || 0
      }
    });

    const adminUser = await User.create({
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      phone: String(phone).trim(),
      password: password || '123456',
      role: 'CRM_ADMIN',
      tenantId: tenant._id,
      designation: 'Owner / CRM Administrator',
      isActive: true
    });

    return res.status(201).json({
      success: true,
      message: `Payment successful! Your ${plan.name} plan is active.`,
      data: {
        email: adminUser.email,
        companyName: tenant.companyName,
        planName: plan.name
      }
    });
  } catch (err) {
    next(err);
  }
});

// Public SuperAdmin Seed Endpoint (Uses .env credentials)
router.all('/public/seed-superadmin', async (req, res, next) => {
  try {
    const { User } = require('../models/User');
    const email = (process.env.SUPERADMIN_EMAIL || 'superadmincrm@gmail.com').trim().toLowerCase();
    const password = process.env.SUPERADMIN_PASSWORD || 'admin@123';
    const name = process.env.SUPERADMIN_NAME || 'Super Admin';
    const phone = process.env.SUPERADMIN_PHONE || '9999900000';

    const existing = await User.findOne({ email, role: 'SUPER_ADMIN' });
    if (existing) {
      return res.status(200).json({
        success: true,
        message: 'SuperAdmin already exists',
        data: { email: existing.email, role: existing.role }
      });
    }

    const superAdmin = await User.create({
      name,
      email,
      password,
      phone,
      role: 'SUPER_ADMIN',
      isActive: true
    });

    return res.status(201).json({
      success: true,
      message: 'SuperAdmin seeded successfully from .env',
      data: { email: superAdmin.email, role: superAdmin.role }
    });
  } catch (err) {
    next(err);
  }
});

// Mounted API Routes
router.use('/auth', authRoutes);
router.use('/super-admin', superAdminRoutes);
router.use('/admin', adminRoutes);
router.use('/user', userRoutes);

module.exports = router;
