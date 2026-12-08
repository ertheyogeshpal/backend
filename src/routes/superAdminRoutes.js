const express = require('express');
const router = express.Router();
const {
  getDashboardStats,
  getAllTenants,
  createTenant,
  updateTenant,
  assignSubscription,
  getAllPlans,
  createPlan,
  updatePlan,
  deletePlan,
  getSupportSettings,
  updateSupportSettings,
  getAllSupportTickets,
  updateSupportTicket,
  getDemoRequests,
  updateDemoRequest,
  getPurchaseRequests,
  updatePurchaseRequest,
  getPlatformAnalytics
} = require('../controllers/superAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');

// SuperAdmin Only Guard
router.use(protect);
router.use(authorize('SUPER_ADMIN'));

// Platform Dashboard & Analytics
router.get('/dashboard', getDashboardStats);
router.get('/analytics', getPlatformAnalytics);

// Tenant Management ("User Create & Manage" for Tenants & Admins)
router.get('/tenants', getAllTenants);
router.post('/tenants', createTenant);
router.put('/tenants/:id', updateTenant);
router.post('/tenants/:id/subscription', assignSubscription);

// Subscriptions Plan Management ("Subscriptions")
router.get('/plans', getAllPlans);
router.post('/plans', createPlan);
router.put('/plans/:id', updatePlan);
router.delete('/plans/:id', deletePlan);

// Platform Support Contact Settings & Tickets (Dynamic Support Management)
router.get('/support-settings', getSupportSettings);
router.put('/support-settings', updateSupportSettings);
router.get('/support-tickets', getAllSupportTickets);
router.put('/support-tickets/:id', updateSupportTicket);

// Demo Requests from Landing Page
router.get('/demo-requests', getDemoRequests);
router.put('/demo-requests/:id', updateDemoRequest);

// Paid Website Purchases (SuperAdmin creates tenant manually)
router.get('/purchases', getPurchaseRequests);
router.put('/purchases/:id', updatePurchaseRequest);

module.exports = router;
