const express = require('express');
const router = express.Router();
const multer = require('multer');

// Configure multer for in-memory file uploads (up to 25MB for 10,000+ leads Excel)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 } // 25MB limit
});

const {
  getAdminDashboard,
  getMySubscription,
  requestPlanUpgrade,
  getTeamUsers,
  createTeamUser,
  updateTeamUser,
  deleteTeamUser,
  getAllLeads,
  createLead,
  assignLeads,
  updateLead,
  deleteLead,
  addLeadFollowUp,
  importSampleLeads,
  downloadSampleExcel,
  bulkImportLeads,
  uploadExcelLeads,
  getPipelineSettings,
  addCustomStatus,
  deleteCustomStatus,
  addCallOutcome,
  deleteCallOutcome,
  getSupportInfo,
  submitSupportTicket,
  getMySupportTickets,
  getAdminProfile,
  updateAdminProfile,
  changeAdminPassword,
  getServices,
  addService,
  deleteService,
  exportLeadsToExcel,
  createRazorpayOrder,
  verifyRazorpayPayment,
  assignGroupLeads,
  getEmployeeMonthlyReport,
  setupAutoPay,
  verifyAutoPay,
  cancelAutoPay
} = require('../controllers/crmAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');
const tenantMiddleware = require('../middleware/tenantMiddleware');
const {
  requireActiveSubscription,
  checkUserLimit,
  checkLeadLimit
} = require('../middleware/subscriptionCheck');

// CRM Admin Guard
router.use(protect);
router.use(authorize('CRM_ADMIN'));
router.use(tenantMiddleware);

// Dashboard
router.get('/dashboard', getAdminDashboard);

// "My Subscription"
router.get('/subscription', getMySubscription);
router.post('/subscription/upgrade-request', requestPlanUpgrade);
router.post('/subscription/create-order', createRazorpayOrder);
router.post('/subscription/verify-payment', verifyRazorpayPayment);
router.post('/subscription/setup-autopay', setupAutoPay);
router.post('/subscription/verify-autopay', verifyAutoPay);
router.post('/subscription/cancel-autopay', cancelAutoPay);

// "User Create" & Team Management (Assign / Unassign)
router.get('/users', getTeamUsers);
router.post('/users', requireActiveSubscription, checkUserLimit, createTeamUser);
router.put('/users/:id', updateTeamUser);
router.delete('/users/:id', deleteTeamUser);

// "Leads Manage & Assign"
router.get('/leads', getAllLeads);
router.get('/leads/sample-excel', downloadSampleExcel); // Download Sample Template
router.get('/leads/export-excel', exportLeadsToExcel); // Export Leads to Excel
router.post('/leads', requireActiveSubscription, checkLeadLimit, createLead);
router.post('/leads/assign', assignLeads); // Assign / Unassign leads
router.post('/leads/assign-group', assignGroupLeads); // Group-wise assign
router.get('/reports/employees', getEmployeeMonthlyReport); // Monthly/Range report
router.post('/leads/import', requireActiveSubscription, checkLeadLimit, importSampleLeads);
router.post('/leads/bulk-import', requireActiveSubscription, checkLeadLimit, bulkImportLeads); // JSON array bulk import
router.post('/leads/upload-excel', upload.single('file'), requireActiveSubscription, checkLeadLimit, uploadExcelLeads); // Multipart Excel upload
router.post('/leads/:id/follow-up', addLeadFollowUp);
router.put('/leads/:id', updateLead);
router.delete('/leads/:id', deleteLead);

// Products & Services Master Catalog
router.get('/services', getServices);
router.post('/services', addService);
router.delete('/services/:name', deleteService);

// Dynamic Pipeline Settings (Lead Statuses & Call Outcomes)
router.get('/pipeline-settings', getPipelineSettings);
router.post('/pipeline-settings/statuses', addCustomStatus);
router.delete('/pipeline-settings/statuses/:statusName', deleteCustomStatus);
router.post('/pipeline-settings/outcomes', addCallOutcome);
router.delete('/pipeline-settings/outcomes/:outcomeName', deleteCallOutcome);

// Dynamic Platform Support & Helpdesk for CRM Admins
router.get('/support', getSupportInfo);
router.post('/support/ticket', submitSupportTicket);
router.get('/support/tickets', getMySupportTickets);

// Admin Profile & Company Branding Management
router.get('/profile', getAdminProfile);
router.put('/profile', updateAdminProfile);
router.put('/profile/password', changeAdminPassword);

module.exports = router;
