const { Lead } = require('../models/Lead');
const { Tenant } = require('../models/Tenant');
const AppError = require('../utils/appError');
const { sendSuccess } = require('../utils/apiResponse');

const DEFAULT_LEAD_STATUSES = [
  { name: 'PENDING', label: 'Pending (New Inquiries)', category: 'PENDING', color: '#f59e0b', isDefault: true },
  { name: 'FOLLOW_UP', label: 'Follow Up (Discussion in Progress)', category: 'FOLLOW_UP', color: '#0284c7', isDefault: true },
  { name: 'QUOTATION_SENT', label: 'Quotation Sent / Under Review', category: 'FOLLOW_UP', color: '#8b5cf6', isDefault: false },
  { name: 'CLOSED_WON', label: 'Closed Won (Deal Converted)', category: 'CLOSED_WON', color: '#10b981', isDefault: true },
  { name: 'CLOSED_LOST', label: 'Closed Lost (Not Interested)', category: 'CLOSED_LOST', color: '#ef4444', isDefault: true }
];

const DEFAULT_CALL_OUTCOMES = [
  { name: 'Connected - Discussion in progress' },
  { name: 'Connected - Follow-up requested' },
  { name: 'Connected - Sent Quotation / Details' },
  { name: 'Busy / Call Later' },
  { name: 'No Answer / Ringing' },
  { name: 'Switched Off / Not Reachable' },
  { name: 'Deal Converted / Won' },
  { name: 'Not Interested / Closed Lost' }
];

/**
 * CRM User (Telecaller / Sales Agent) Dashboard
 * Strictly scoped to leads assigned to the logged-in user.
 * @route GET /api/v1/user/dashboard
 * @access Private (CRM_USER)
 */
const getUserDashboard = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const tenantId = req.tenantId;

    // Fetch dynamic pipeline settings for this tenant
    const tenant = await Tenant.findById(tenantId);
    const configuredStatuses = tenant?.pipelineSettings?.leadStatuses?.length
      ? tenant.pipelineSettings.leadStatuses
      : DEFAULT_LEAD_STATUSES;

    const pendingNames = configuredStatuses.filter(s => s.category === 'PENDING').map(s => s.name);
    const followUpNames = configuredStatuses.filter(s => s.category === 'FOLLOW_UP').map(s => s.name);
    const closedWonNames = configuredStatuses.filter(s => s.category === 'CLOSED_WON').map(s => s.name);
    const closedLostNames = configuredStatuses.filter(s => s.category === 'CLOSED_LOST').map(s => s.name);

    const pendingQuery = pendingNames.length ? pendingNames : ['PENDING'];
    const followUpQuery = followUpNames.length ? followUpNames : ['FOLLOW_UP'];
    const closedWonQuery = closedWonNames.length ? closedWonNames : ['CLOSED_WON'];
    const closedLostQuery = closedLostNames.length ? closedLostNames : ['CLOSED_LOST'];

    const totalAssigned = await Lead.countDocuments({ tenantId, assignedTo: userId });
    const pendingCount = await Lead.countDocuments({ tenantId, assignedTo: userId, status: { $in: pendingQuery } });
    const followUpCount = await Lead.countDocuments({ tenantId, assignedTo: userId, status: { $in: followUpQuery } });
    const closedWonCount = await Lead.countDocuments({ tenantId, assignedTo: userId, status: { $in: closedWonQuery } });
    const closedLostCount = await Lead.countDocuments({ tenantId, assignedTo: userId, status: { $in: closedLostQuery } });

    // Today's Follow-ups
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const todayFollowUps = await Lead.find({
      tenantId,
      assignedTo: userId,
      status: { $in: followUpQuery },
      followUpDate: { $gte: startOfToday, $lte: endOfToday }
    }).sort({ followUpDate: 1 });

    // Overdue Follow-ups (scheduled before today and still in follow-up)
    const overdueFollowUps = await Lead.find({
      tenantId,
      assignedTo: userId,
      status: { $in: followUpQuery },
      followUpDate: { $lt: startOfToday }
    }).sort({ followUpDate: 1 });

    // Recently assigned pending inquiries awaiting first contact
    const recentPendingLeads = await Lead.find({
      tenantId,
      assignedTo: userId,
      status: { $in: pendingQuery }
    }).sort({ createdAt: -1 }).limit(10);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Agent dashboard statistics retrieved successfully',
      data: {
        stats: {
          totalAssigned,
          pendingCount,
          followUpCount,
          closedWonCount,
          closedLostCount,
          closedTotal: closedWonCount + closedLostCount,
          target: req.user.target || 20,
          progressPercent: Math.min(100, Math.round((closedWonCount / (req.user.target || 20)) * 100))
        },
        todayFollowUps,
        overdueFollowUps,
        recentPendingLeads,
        configuredStatuses
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get "My Leads" for the logged-in CRM User with dynamic tab filtering:
 * - ALL (Total assigned portfolio)
 * - PENDING
 * - FOLLOW_UP
 * - CLOSED (Won / Lost)
 * Plus optional status filter and search query.
 * @route GET /api/v1/user/leads
 * @access Private (CRM_USER)
 */
const getMyLeads = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const tenantId = req.tenantId;
    const { tab = 'ALL', search, status } = req.query;

    const baseFilter = {
      tenantId,
      assignedTo: userId
    };

    const filter = { ...baseFilter };

    // Filter by tab according to dynamic status categories
    const tenant = await Tenant.findById(tenantId);
    const configuredStatuses = tenant?.pipelineSettings?.leadStatuses?.length
      ? tenant.pipelineSettings.leadStatuses
      : DEFAULT_LEAD_STATUSES;

    const pendingNames = configuredStatuses.filter(s => s.category === 'PENDING').map(s => s.name);
    const followUpNames = configuredStatuses.filter(s => s.category === 'FOLLOW_UP').map(s => s.name);
    const closedWonNames = configuredStatuses.filter(s => s.category === 'CLOSED_WON').map(s => s.name);
    const closedLostNames = configuredStatuses.filter(s => s.category === 'CLOSED_LOST').map(s => s.name);
    const closedNames = [...closedWonNames, ...closedLostNames];

    const pendingQuery = pendingNames.length ? pendingNames : ['PENDING'];
    const followUpQuery = followUpNames.length ? followUpNames : ['FOLLOW_UP'];
    const closedQuery = closedNames.length ? closedNames : ['CLOSED_WON', 'CLOSED_LOST'];

    // Dynamic real-time counts across all categories for this employee
    const [allCount, pendingCount, followUpCount, closedCount] = await Promise.all([
      Lead.countDocuments(baseFilter),
      Lead.countDocuments({ ...baseFilter, status: { $in: pendingQuery } }),
      Lead.countDocuments({ ...baseFilter, status: { $in: followUpQuery } }),
      Lead.countDocuments({ ...baseFilter, status: { $in: closedQuery } })
    ]);

    // Apply Tab filter
    if (tab === 'PENDING') {
      filter.status = { $in: pendingQuery };
    } else if (tab === 'FOLLOW_UP') {
      filter.status = { $in: followUpQuery };
    } else if (tab === 'CLOSED_WON') {
      filter.status = { $in: closedWonNames.length ? closedWonNames : ['CLOSED_WON'] };
    } else if (tab === 'CLOSED_LOST') {
      filter.status = { $in: closedLostNames.length ? closedLostNames : ['CLOSED_LOST'] };
    } else if (tab === 'CLOSED') {
      filter.status = { $in: closedQuery };
    }
    // If tab === 'ALL' (or default), no status restriction is added

    // Specific status dropdown filter
    if (status) {
      filter.status = status;
    }

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { mobile: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { serviceRequired: { $regex: search, $options: 'i' } }
      ];
    }

    const leads = await Lead.find(filter)
      .populate('assignedTo', 'name email designation phone')
      .populate('activities.performedBy', 'name email designation')
      .sort({
        followUpDate: 1,
        createdAt: -1
      });

    return sendSuccess(res, {
      statusCode: 200,
      message: 'My leads retrieved successfully',
      data: {
        leads,
        counts: {
          all: allCount,
          pending: pendingCount,
          followUp: followUpCount,
          closed: closedCount
        },
        pipelineStatuses: configuredStatuses
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get single lead details with full activity timeline
 * @route GET /api/v1/user/leads/:id
 * @access Private (CRM_USER)
 */
const getLeadDetail = async (req, res, next) => {
  try {
    const lead = await Lead.findOne({
      _id: req.params.id,
      tenantId: req.tenantId,
      assignedTo: req.user._id
    })
      .populate('assignedTo', 'name email designation phone')
      .populate('activities.performedBy', 'name email designation');

    if (!lead) {
      return next(new AppError('Lead not found or not assigned to you.', 404));
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Lead details retrieved successfully',
      data: { lead }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update Lead Status, schedule follow-up, and record remark/call log
 * @route PUT /api/v1/user/leads/:id/status
 * @route POST /api/v1/user/leads/:id/follow-up
 * @access Private (CRM_USER)
 */
const updateLeadStatus = async (req, res, next) => {
  try {
    const { status, followUpDate, remark, message, callOutcome } = req.body;
    const finalMessage = message || remark || '';

    const lead = await Lead.findOne({
      _id: req.params.id,
      tenantId: req.tenantId,
      assignedTo: req.user._id
    });

    if (!lead) {
      return next(new AppError('Lead not found or not assigned to you.', 404));
    }

    const previousStatus = lead.status;
    let actionDescription = [];

    // Automatically transition to FOLLOW_UP if currently PENDING and adding follow-up/scheduling
    const targetStatus = (lead.status === 'PENDING' && (!status || status === 'PENDING') && (followUpDate || finalMessage))
      ? 'FOLLOW_UP'
      : (status || lead.status);

    if (targetStatus && targetStatus !== previousStatus) {
      lead.status = targetStatus;
      actionDescription.push(`Status changed from ${previousStatus} to ${targetStatus}`);
    }

    if (followUpDate) {
      lead.followUpDate = new Date(followUpDate);
      actionDescription.push(`Follow-up scheduled: ${new Date(followUpDate).toLocaleDateString()}`);
    }

    if (finalMessage) {
      lead.notes = `${lead.notes ? `${lead.notes}\n` : ''}[${new Date().toLocaleDateString()} - ${req.user.name}]: ${finalMessage}`;
      actionDescription.push(`Message: "${finalMessage}"`);
    }

    if (callOutcome) {
      actionDescription.push(`Call Outcome: ${callOutcome}`);
    }

    // Record activity in lead timeline (latest first)
    lead.activities.unshift({
      action: status && status !== previousStatus ? `Status: ${status}` : 'Follow-up Added',
      performedBy: req.user._id,
      performedByName: req.user.name,
      performedByRole: req.user.designation || 'Sales Agent',
      message: finalMessage,
      callOutcome: callOutcome || '',
      followUpDate: followUpDate ? new Date(followUpDate) : null,
      details: actionDescription.join(' | ') || 'Follow-up recorded.',
      timestamp: new Date()
    });

    await lead.save();

    const populatedLead = await Lead.findById(lead._id)
      .populate('assignedTo', 'name email designation phone')
      .populate('activities.performedBy', 'name email designation');

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Follow-up discussion and status saved successfully!',
      data: { lead: populatedLead }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Dynamic Pipeline Settings for Telecallers
 * @route GET /api/v1/user/pipeline-settings
 * @access Private (CRM_USER)
 */
const getPipelineSettings = async (req, res, next) => {
  try {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return next(new AppError('Tenant not found', 404));

    const leadStatuses = tenant.pipelineSettings?.leadStatuses?.length
      ? tenant.pipelineSettings.leadStatuses
      : DEFAULT_LEAD_STATUSES;

    const callOutcomes = tenant.pipelineSettings?.callOutcomes?.length
      ? tenant.pipelineSettings.callOutcomes
      : DEFAULT_CALL_OUTCOMES;

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Pipeline settings retrieved',
      data: { leadStatuses, callOutcomes }
    });
  } catch (error) {
    next(error);
  }
};

const getServices = async (req, res, next) => {
  try {
    const tenant = req.tenant;
    const defaultServices = [
      { name: 'Website & Web Application Development' },
      { name: 'Mobile App Development (iOS & Android)' },
      { name: 'Digital Marketing & SEO' },
      { name: 'Cloud Infrastructure & DevOps' },
      { name: 'Custom CRM & ERP Software' }
    ];
    const services = tenant?.services && tenant.services.length > 0 ? tenant.services : defaultServices;
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Services retrieved',
      data: { services }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getUserDashboard,
  getMyLeads,
  getLeadDetail,
  updateLeadStatus,
  getPipelineSettings,
  getServices
};
