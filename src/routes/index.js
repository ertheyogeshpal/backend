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

// Public Demo Request Endpoint (No Auth Required)
router.post('/public/demo-request', async (req, res, next) => {
  try {
    const DemoRequest = require('../models/DemoRequest');
    const { name, email, phone, companyName, notes } = req.body;
    if (!name || !email || !phone) {
      return res.status(400).json({ success: false, message: 'Name, email, and mobile number are required.' });
    }
    const demo = await DemoRequest.create({
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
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

// Mounted API Routes
router.use('/auth', authRoutes);
router.use('/super-admin', superAdminRoutes);
router.use('/admin', adminRoutes);
router.use('/user', userRoutes);

module.exports = router;
