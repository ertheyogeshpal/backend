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

    // Send designed HTML notification email to digicoderstech@gmail.com
    try {
      const nodemailer = require('nodemailer');
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.SMTP_EMAIL || 'palyogesh508@gmail.com',
          pass: process.env.SMTP_PASS || 'dsaa ghgp wvyc yfga'
        }
      });

      const uniqueId = `DIGI-${demo._id.toString().slice(-6).toUpperCase()}`;
      const cleanDigits = String(demo.phone).replace(/\D/g, '');
      const waPhone = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
      const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(`Hello ${demo.name}, thank you for booking a DigiCRM Free Demo (Ref: ${uniqueId})!`)}`;

      await transporter.sendMail({
        from: `"DigiCRM Demo Alert" <${process.env.SMTP_EMAIL || 'palyogesh508@gmail.com'}>`,
        to: process.env.DEMO_NOTIFY_EMAIL || 'digicoderstech@gmail.com',
        subject: `New DigiCRM Demo Request [${uniqueId}] - ${demo.name}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
            <div style="background: linear-gradient(135deg, #2563eb, #4f46e5); padding: 20px 24px; color: #ffffff;">
              <h2 style="margin: 0; font-size: 20px;">New Free Demo Request</h2>
              <p style="margin: 4px 0 0; font-size: 13px; color: #dbeafe;">Ref ID: <strong>${uniqueId}</strong></p>
            </div>
            <div style="padding: 24px; background: #ffffff; color: #0f172a;">
              <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 20px;">
                <tr><td style="padding: 8px 0; color: #64748b;">Unique ID:</td><td style="padding: 8px 0; font-weight: bold;">${uniqueId}</td></tr>
                <tr><td style="padding: 8px 0; color: #64748b;">Name:</td><td style="padding: 8px 0; font-weight: bold;">${demo.name}</td></tr>
                <tr><td style="padding: 8px 0; color: #64748b;">Mobile:</td><td style="padding: 8px 0; font-weight: bold;">${demo.phone}</td></tr>
                <tr><td style="padding: 8px 0; color: #64748b;">Requested At:</td><td style="padding: 8px 0;">${new Date(demo.createdAt).toLocaleString('en-IN')}</td></tr>
              </table>
              <div style="display: flex; gap: 12px;">
                <a href="tel:${demo.phone}" style="display: inline-block; padding: 10px 18px; background: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px;">Call Now</a>
                <a href="${waUrl}" style="display: inline-block; padding: 10px 18px; background: #16a34a; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; margin-left: 8px;">WhatsApp</a>
              </div>
            </div>
          </div>
        `
      });
    } catch (mailErr) {
      console.error('Demo notification email failed:', mailErr.message);
    }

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
    const PurchaseRequest = require('../models/PurchaseRequest');

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      name,
      email,
      phone,
      companyName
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

    const purchase = await PurchaseRequest.create({
      name: String(name).trim(),
      companyName: String(companyName).trim(),
      phone: String(phone).trim(),
      email: String(email).trim().toLowerCase(),
      plan: plan._id,
      planName: plan.name,
      planCode: plan.code,
      amount: Number(plan.price) || 0,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      status: 'PAID_PENDING_SETUP'
    });

    return res.status(201).json({
      success: true,
      message: `Payment successful! Payment ID: ${razorpay_payment_id}. Our team will activate your CRM account and share your login details shortly.`,
      data: { purchase }
    });
  } catch (err) {
    next(err);
  }
});

// Public SuperAdmin Seed Endpoint (Uses .env credentials)
router.all('/public/seed-superadmin', async (req, res, next) => {
  try {
    const { User } = require('../models/User');
    const email = (process.env.SUPERADMIN_EMAIL || 'theyogeshpal@gmail.com').trim().toLowerCase();
    const password = process.env.SUPERADMIN_PASSWORD || 'theyogeshpal';
    const name = process.env.SUPERADMIN_NAME || 'Super Admin';
    const phone = process.env.SUPERADMIN_PHONE || '9999900000';

    const existing = await User.findOne({ email, role: 'SUPER_ADMIN' });
    if (existing) {
      existing.password = password;
      existing.isActive = true;
      await existing.save();
      return res.status(200).json({
        success: true,
        message: 'SuperAdmin credentials updated successfully',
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

// Razorpay Webhook Handler (Public - Verified via x-razorpay-signature)
router.post('/webhooks/razorpay', async (req, res) => {
  try {
    const crypto = require('crypto');
    const { Tenant } = require('../models/Tenant');
    const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
    const signature = req.headers['x-razorpay-signature'];

    if (webhookSecret) {
      if (!signature) return res.status(401).json({ error: 'Missing webhook signature' });
      const payloadData = req.rawBody ? req.rawBody : JSON.stringify(req.body);
      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(payloadData)
        .digest('hex');
      if (expected !== signature) {
        return res.status(401).json({ error: 'Invalid webhook signature' });
      }
    }

    const event = req.body?.event;
    const subEntity = req.body?.payload?.subscription?.entity;
    const payEntity = req.body?.payload?.payment?.entity;
    const subId = subEntity?.id || payEntity?.subscription_id;

    if (!subId) {
      return res.status(200).json({ status: 'ignored' });
    }

    const tenant = await Tenant.findOne({ razorpaySubscriptionId: subId });
    if (!tenant) {
      return res.status(200).json({ status: 'tenant_not_found' });
    }

    if (['mandate.revoked', 'mandate.paused', 'subscription.cancelled', 'subscription.paused', 'subscription.halted'].includes(event)) {
      tenant.isAutoPayEnabled = false;
      tenant.autoPayStatus = 'CANCELLED';
      tenant.razorpaySubscriptionId = null;
      await tenant.save();
    } else if (event === 'payment.failed') {
      tenant.autoPayStatus = 'PAYMENT_FAILED';
      tenant.autoPayFailureReason = payEntity?.error_description || 'Auto-debit failed';
      await tenant.save();
    } else if (event === 'subscription.charged' || (event === 'payment.captured' && payEntity?.notes?.type === 'AUTOPAY_RENEWAL')) {
      const paymentId = payEntity?.id;
      if (paymentId && tenant.lastTransactionRef === paymentId) {
        return res.status(200).json({ status: 'already_processed' });
      }
      if (tenant.autoPayStatus !== 'CANCELLED') {
        const currentEnd = tenant.subscription?.endDate ? new Date(tenant.subscription.endDate) : new Date();
        const baseDate = currentEnd > new Date() ? currentEnd : new Date();
        const days = tenant.subscription?.durationDays || 30;
        tenant.subscription.endDate = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
        tenant.subscription.status = 'ACTIVE';
        tenant.autoPayStatus = 'ACTIVE';
        tenant.autoPayFailureReason = '';
        if (paymentId) tenant.lastTransactionRef = paymentId;
        await tenant.save();
      }
    }

    return res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('Razorpay webhook error:', err.message);
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Mounted API Routes
router.use('/auth', authRoutes);
router.use('/super-admin', superAdminRoutes);
router.use('/admin', adminRoutes);
router.use('/user', userRoutes);

module.exports = router;
