const express = require('express');
const router = express.Router();
const {
  getUserDashboard,
  getMyLeads,
  getLeadDetail,
  updateLeadStatus,
  getPipelineSettings,
  getServices
} = require('../controllers/crmUserController');
const { protect, authorize } = require('../middleware/authMiddleware');
const tenantMiddleware = require('../middleware/tenantMiddleware');

// CRM User Guard
router.use(protect);
router.use(authorize('CRM_USER'));
router.use(tenantMiddleware);

// CRM User Dashboard
router.get('/dashboard', getUserDashboard);

// "My Leads" (Pending / Follow up / Closed)
router.get('/leads', getMyLeads);
router.get('/pipeline-settings', getPipelineSettings);
router.get('/services', getServices);
router.get('/leads/:id', getLeadDetail);
router.put('/leads/:id/status', updateLeadStatus);
router.post('/leads/:id/follow-up', updateLeadStatus);

module.exports = router;
