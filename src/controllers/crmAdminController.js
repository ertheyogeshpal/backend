const { User } = require('../models/User');
const { Tenant } = require('../models/Tenant');
const { Lead } = require('../models/Lead');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const PlatformSetting = require('../models/PlatformSetting');
const SupportTicket = require('../models/SupportTicket');
const AppError = require('../utils/appError');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * CRM Admin Dashboard Overview:
 * Aggregates tenant leads, status distributions, user performance, and subscription usage.
 * @route GET /api/v1/admin/dashboard
 * @access Private (CRM_ADMIN)
 */
const getAdminDashboard = async (req, res, next) => {
  try {
    const tenantId = req.tenantId;

    // Lead counts by status
    const totalLeads = await Lead.countDocuments({ tenantId });
    const pendingLeads = await Lead.countDocuments({ tenantId, status: 'PENDING' });
    const followUpLeads = await Lead.countDocuments({ tenantId, status: 'FOLLOW_UP' });
    const wonLeads = await Lead.countDocuments({ tenantId, status: 'CLOSED_WON' });
    const lostLeads = await Lead.countDocuments({ tenantId, status: 'CLOSED_LOST' });
    const unassignedLeads = await Lead.countDocuments({ tenantId, assignedTo: null });
    const assignedLeads = totalLeads - unassignedLeads;

    // Team users count
    const totalUsers = await User.countDocuments({ tenantId, role: 'CRM_USER' });
    const activeUsers = await User.countDocuments({ tenantId, role: 'CRM_USER', isActive: true });

    // Agent performance breakdown with Target tracking
    const teamUsers = await User.find({ tenantId, role: 'CRM_USER' }).select('name email designation isActive target');
    const agentPerformance = await Promise.all(
      teamUsers.map(async (agent) => {
        const assigned = await Lead.countDocuments({ tenantId, assignedTo: agent._id });
        const pending = await Lead.countDocuments({ tenantId, assignedTo: agent._id, status: 'PENDING' });
        const followUp = await Lead.countDocuments({ tenantId, assignedTo: agent._id, status: 'FOLLOW_UP' });
        const won = await Lead.countDocuments({ tenantId, assignedTo: agent._id, status: 'CLOSED_WON' });
        const target = agent.target || 20;
        const progressPercent = Math.min(100, Math.round((won / target) * 100));
        return {
          user: agent,
          assigned,
          pending,
          followUp,
          won,
          target,
          progressPercent
        };
      })
    );

    // Monthly Lead Acquisition and Won Conversions Trend (Last 6 Months)
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyTrends = [];
    const currentDate = new Date();
    for (let i = 5; i >= 0; i--) {
      const dStart = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
      const dEnd = new Date(currentDate.getFullYear(), currentDate.getMonth() - i + 1, 1);
      const mLabel = `${monthNames[dStart.getMonth()]} ${dStart.getFullYear().toString().slice(2)}`;

      const acquired = await Lead.countDocuments({
        tenantId,
        createdAt: { $gte: dStart, $lt: dEnd }
      });
      const won = await Lead.countDocuments({
        tenantId,
        status: 'CLOSED_WON',
        updatedAt: { $gte: dStart, $lt: dEnd }
      });

      monthlyTrends.push({
        month: mLabel,
        acquired,
        won
      });
    }

    // Pipeline Breakdown with dynamic tenant statuses
    const tenantObj = await Tenant.findById(tenantId);
    const configuredStatuses = tenantObj?.pipelineSettings?.leadStatuses?.length
      ? tenantObj.pipelineSettings.leadStatuses
      : DEFAULT_LEAD_STATUSES;

    const pipelineBreakdown = await Promise.all(
      configuredStatuses.map(async (st) => {
        const count = await Lead.countDocuments({ tenantId, status: st.name });
        return {
          name: st.name,
          label: st.label || st.name,
          category: st.category || 'FOLLOW_UP',
          color: st.color || '#4f46e5',
          count
        };
      })
    );

    // Recent 5 leads
    const recentLeads = await Lead.find({ tenantId })
      .populate('assignedTo', 'name email')
      .sort({ createdAt: -1 })
      .limit(5);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'CRM Admin dashboard metrics retrieved successfully',
      data: {
        counts: {
          totalLeads,
          pendingLeads,
          followUpLeads,
          wonLeads,
          lostLeads,
          unassignedLeads,
          assignedLeads,
          totalUsers,
          activeUsers
        },
        subscription: req.tenant.subscription,
        agentPerformance,
        monthlyTrends,
        pipelineBreakdown,
        recentLeads
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * My Subscription details & usage metrics
 * @route GET /api/v1/admin/subscription
 * @access Private (CRM_ADMIN)
 */
const getMySubscription = async (req, res, next) => {
  try {
    const tenant = await Tenant.findById(req.tenantId).populate('subscription.plan');
    const usersCount = await User.countDocuments({ tenantId: req.tenantId, role: 'CRM_USER' });
    const leadsCount = await Lead.countDocuments({ tenantId: req.tenantId });

    const endDate = new Date(tenant.subscription.endDate);
    const now = new Date();
    const daysRemaining = Math.max(0, Math.ceil((endDate - now) / (1000 * 60 * 60 * 24)));

    // Fetch all active platform plans so admin can compare and upgrade
    const availablePlans = await SubscriptionPlan.find({ isActive: true }).sort({ price: 1 });
    const platformSettings = await PlatformSetting.findOne({ key: 'GLOBAL_CONFIG' });

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Subscription details retrieved successfully',
      data: {
        subscription: tenant.subscription,
        usage: {
          usersCount,
          maxUsers: tenant.subscription.maxUsers,
          usersPercentage: Math.min(100, Math.round((usersCount / tenant.subscription.maxUsers) * 100)),
          leadsCount,
          isUnlimitedLeads: true,
          daysRemaining,
          isExpired: now > endDate
        },
        availablePlans,
        supportContact: {
          whatsapp: platformSettings?.supportWhatsApp || '+91 98765 43210',
          phone: platformSettings?.supportPhone || '+91 98765 43210',
          email: platformSettings?.supportEmail || 'support@DigiCRM.in'
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Request Plan Upgrade or Renewal
 * @route POST /api/v1/admin/subscription/upgrade-request
 * @access Private (CRM_ADMIN)
 */
const requestPlanUpgrade = async (req, res, next) => {
  try {
    const { planId, notes } = req.body;
    const plan = await SubscriptionPlan.findById(planId);
    if (!plan) {
      return next(new AppError('Selected subscription plan not found', 404));
    }

    const ticketCount = await SupportTicket.countDocuments();
    const ticketNumber = `TKT-${1000 + ticketCount + 1}`;
    const tenant = req.tenant;

    const ticket = await SupportTicket.create({
      ticketNumber,
      tenantId: req.tenantId,
      userId: req.user._id,
      tenantName: tenant?.companyName || 'Business Organization',
      adminName: req.user.name,
      adminEmail: req.user.email,
      adminPhone: req.user.phone || '',
      subject: `Subscription Upgrade Request: ${plan.name} Plan`,
      category: 'Billing & Subscription',
      priority: 'HIGH',
      message: `Admin ${req.user.name} from "${tenant?.companyName}" has requested an upgrade to the "${plan.name}" plan (${plan.maxUsers} Member Seats, ₹${plan.price} / ${plan.durationDays} Days). Notes: ${notes || 'None'}.`,
      status: 'OPEN'
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: `Upgrade request submitted successfully! Your Ticket ID is ${ticketNumber}. Our support team will assist you shortly.`,
      data: { ticket }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Team User Management: Get all CRM Users for this tenant
 * @route GET /api/v1/admin/users
 * @access Private (CRM_ADMIN)
 */
const getTeamUsers = async (req, res, next) => {
  try {
    const users = await User.find({
      tenantId: req.tenantId,
      role: 'CRM_USER'
    }).sort({ createdAt: -1 });

    const usersWithStats = await Promise.all(
      users.map(async (u) => {
        const assignedLeadsCount = await Lead.countDocuments({
          tenantId: req.tenantId,
          assignedTo: u._id
        });
        const convertedCount = await Lead.countDocuments({
          tenantId: req.tenantId,
          assignedTo: u._id,
          status: 'CLOSED_WON'
        });
        return {
          ...u.toObject(),
          stats: {
            assignedLeadsCount,
            convertedCount
          }
        };
      })
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Team users retrieved successfully',
      data: { users: usersWithStats }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create a new CRM User (Telecaller / Sales Agent)
 * @route POST /api/v1/admin/users
 * @access Private (CRM_ADMIN)
 */
const createTeamUser = async (req, res, next) => {
  try {
    const { name, email, phone, password, designation, target } = req.body;

    if (!name || !email || !password) {
      return next(new AppError('Name, email, and password are required to create a user.', 400));
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return next(new AppError(`A user with email ${email} already exists.`, 409));
    }

    const newUser = await User.create({
      name,
      email: email.toLowerCase(),
      phone: phone || '',
      password,
      role: 'CRM_USER',
      tenantId: req.tenantId,
      designation: designation || 'Sales Representative',
      target: Number(target) || 20,
      isActive: true
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'CRM User created successfully',
      data: { user: newUser }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update CRM User
 * @route PUT /api/v1/admin/users/:id
 * @access Private (CRM_ADMIN)
 */
const updateTeamUser = async (req, res, next) => {
  try {
    const { name, phone, designation, isActive, password, target } = req.body;

    const user = await User.findOne({ _id: req.params.id, tenantId: req.tenantId });
    if (!user) {
      return next(new AppError('CRM User not found under your organization.', 404));
    }

    if (name) user.name = name;
    if (phone !== undefined) user.phone = phone;
    if (designation) user.designation = designation;
    if (isActive !== undefined) user.isActive = isActive;
    if (password) user.password = password;
    if (target !== undefined) user.target = Number(target) || 20;

    await user.save();

    await user.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: 'User updated successfully',
      data: { user }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete / Remove CRM User (Unassigns their active leads first)
 * @route DELETE /api/v1/admin/users/:id
 * @access Private (CRM_ADMIN)
 */
const deleteTeamUser = async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.params.id, tenantId: req.tenantId });
    if (!user) {
      return next(new AppError('User not found under your organization.', 404));
    }

    // Unassign leads assigned to this user
    await Lead.updateMany(
      { tenantId: req.tenantId, assignedTo: user._id },
      {
        $set: { assignedTo: null, assignedAt: null },
        $push: {
          activities: {
            action: 'Unassigned',
            performedBy: req.user._id,
            performedByName: req.user.name,
            details: `Unassigned because user ${user.name} was removed.`,
            timestamp: new Date()
          }
        }
      }
    );

    await User.findByIdAndDelete(user._id);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'User deleted and associated leads unassigned successfully'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Leads Management: Get All Leads for Tenant with Server-Side Pagination, filtering & search
 * @route GET /api/v1/admin/leads
 * @access Private (CRM_ADMIN)
 */
const getAllLeads = async (req, res, next) => {
  try {
    const { status, assignedTo, search, serviceRequired, assignmentTab } = req.query;

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(500, parseInt(req.query.limit, 10) || 100));
    const skip = (page - 1) * limit;

    const filter = { tenantId: req.tenantId };

    if (status) {
      filter.status = status;
    }

    // Dynamic separation of Unassigned vs Assigned leads
    if (assignmentTab === 'unassigned') {
      filter.assignedTo = null;
    } else if (assignmentTab === 'assigned') {
      if (assignedTo && assignedTo !== 'unassigned') {
        filter.assignedTo = assignedTo;
      } else {
        filter.assignedTo = { $ne: null };
      }
    } else if (assignedTo === 'unassigned') {
      filter.assignedTo = null;
    } else if (assignedTo) {
      filter.assignedTo = assignedTo;
    }

    if (serviceRequired) {
      filter.serviceRequired = { $regex: serviceRequired, $options: 'i' };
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

    const totalLeads = await Lead.countDocuments(filter);
    const totalPages = Math.ceil(totalLeads / limit) || 1;

    // Assignment counts for admin tabs
    const [totalAllCount, unassignedCount, assignedCount] = await Promise.all([
      Lead.countDocuments({ tenantId: req.tenantId }),
      Lead.countDocuments({ tenantId: req.tenantId, assignedTo: null }),
      Lead.countDocuments({ tenantId: req.tenantId, assignedTo: { $ne: null } })
    ]);

    const leads = await Lead.find(filter)
      .populate('assignedTo', 'name email designation phone')
      .populate('activities.performedBy', 'name email designation')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Leads retrieved successfully',
      data: {
        leads,
        counts: {
          total: totalAllCount,
          unassigned: unassignedCount,
          assigned: assignedCount
        },
        pagination: {
          page,
          limit,
          totalLeads,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create a new Lead (Name, Mobile, Email, Service Required)
 * @route POST /api/v1/admin/leads
 * @access Private (CRM_ADMIN)
 */
const createLead = async (req, res, next) => {
  try {
    const { name, mobile, phone, email, serviceRequired, status, assignedTo, notes, followUpDate } = req.body;

    const clientMobile = (mobile || phone || '').toString().trim();
    if (!clientMobile) {
      return next(new AppError('Client mobile number is required.', 400));
    }

    const cleanDigits = clientMobile.replace(/[^0-9]/g, '');
    if (cleanDigits.length < 10 || cleanDigits.length > 13) {
      return next(new AppError('Please enter a valid 10-digit mobile number.', 400));
    }

    if (email && email.toString().trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.toString().trim())) {
        return next(new AppError('Please provide a valid email address.', 400));
      }
    }

    if (!serviceRequired || !serviceRequired.toString().trim()) {
      return next(new AppError('Please specify or select the service required.', 400));
    }

    let assignedUser = null;
    if (assignedTo) {
      assignedUser = await User.findOne({ _id: assignedTo, tenantId: req.tenantId });
    }

    const lead = await Lead.create({
      tenantId: req.tenantId,
      name: (name && name.toString().trim()) ? name.toString().trim() : `Client ${clientMobile}`,
      mobile: clientMobile,
      phone: clientMobile,
      email: (email || '').toString().trim(),
      serviceRequired: (serviceRequired || 'General Inquiry').toString().trim(),
      groupName: (req.body.groupName || '').toString().trim(),
      status: status || 'PENDING',
      assignedTo: assignedUser ? assignedUser._id : null,
      assignedAt: assignedUser ? new Date() : null,
      followUpDate: followUpDate ? new Date(followUpDate) : null,
      notes: notes || '',
      activities: [
        {
          action: 'Lead Created',
          performedBy: req.user._id,
          performedByName: req.user.name,
          details: `Client inquiry created for service: "${serviceRequired}"${assignedUser ? ` and assigned to ${assignedUser.name}` : ''}.`,
          timestamp: new Date()
        }
      ]
    });

    const populatedLead = await Lead.findById(lead._id).populate('assignedTo', 'name email');

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Lead created successfully',
      data: { lead: populatedLead }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Assign or Unassign Leads (Single or Bulk, with Reassign audit history)
 * @route POST /api/v1/admin/leads/assign
 * @access Private (CRM_ADMIN)
 */
const assignLeads = async (req, res, next) => {
  try {
    const { leadIds, assignedTo, reason } = req.body;

    if (!Array.isArray(leadIds) || leadIds.length === 0) {
      return next(new AppError('Please provide an array of lead IDs to assign.', 400));
    }

    let targetUser = null;
    if (assignedTo && assignedTo !== 'unassign') {
      targetUser = await User.findOne({ _id: assignedTo, tenantId: req.tenantId });
      if (!targetUser) {
        return next(new AppError('Assigned user not found in your organization.', 404));
      }
    }

    const leads = await Lead.find({ _id: { $in: leadIds }, tenantId: req.tenantId }).populate('assignedTo', 'name');

    for (const lead of leads) {
      const prevAssignee = lead.assignedTo ? lead.assignedTo.name : 'Unassigned';
      lead.assignedTo = targetUser ? targetUser._id : null;
      lead.assignedAt = targetUser ? new Date() : null;

      let detailMsg = '';
      if (targetUser) {
        if (prevAssignee !== 'Unassigned' && prevAssignee !== targetUser.name) {
          detailMsg = `Lead reassigned from ${prevAssignee} to ${targetUser.name} by Admin ${req.user.name}.${reason ? ` Reason: "${reason}"` : ''}`;
        } else {
          detailMsg = `Lead assigned to ${targetUser.name} by Admin ${req.user.name}.${reason ? ` Note: "${reason}"` : ''}`;
        }
      } else {
        detailMsg = `Lead unassigned from ${prevAssignee} back to pool by Admin ${req.user.name}.${reason ? ` Note: "${reason}"` : ''}`;
      }

      lead.activities.unshift({
        action: targetUser ? (prevAssignee !== 'Unassigned' ? 'Reassigned' : 'Assigned') : 'Unassigned',
        performedBy: req.user._id,
        performedByName: req.user.name,
        performedByRole: req.user.designation || 'CRM Admin',
        message: detailMsg,
        details: detailMsg,
        timestamp: new Date()
      });

      await lead.save();
    }

    const actionText = targetUser ? `Assigned to ${targetUser.name}` : 'Unassigned';

    return sendSuccess(res, {
      statusCode: 200,
      message: `Successfully ${actionText.toLowerCase()} ${leadIds.length} lead(s).`
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update Lead
 * @route PUT /api/v1/admin/leads/:id
 * @access Private (CRM_ADMIN)
 */
const updateLead = async (req, res, next) => {
  try {
    const lead = await Lead.findOne({ _id: req.params.id, tenantId: req.tenantId });
    if (!lead) {
      return next(new AppError('Lead not found.', 404));
    }

    const { name, mobile, phone, email, serviceRequired, status, assignedTo, notes, followUpDate } = req.body;

    if (name) {
      if (!name.toString().trim()) {
        return next(new AppError('Client name cannot be empty.', 400));
      }
      lead.name = name.toString().trim();
    }
    if (mobile || phone) {
      const updatedMobile = (mobile || phone).toString().trim();
      const cleanDigits = updatedMobile.replace(/[^0-9]/g, '');
      if (cleanDigits.length < 10 || cleanDigits.length > 13) {
        return next(new AppError('Please enter a valid 10-digit mobile number.', 400));
      }
      lead.mobile = updatedMobile;
      lead.phone = updatedMobile;
    }
    if (email !== undefined) {
      if (email && email.toString().trim()) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email.toString().trim())) {
          return next(new AppError('Please provide a valid email address.', 400));
        }
        lead.email = email.toString().trim();
      } else {
        lead.email = '';
      }
    }
    if (serviceRequired) lead.serviceRequired = serviceRequired.toString().trim();
    if (notes !== undefined) lead.notes = notes;
    if (followUpDate !== undefined) lead.followUpDate = followUpDate ? new Date(followUpDate) : null;

    if (status && status !== lead.status) {
      lead.activities.push({
        action: 'Status Changed',
        performedBy: req.user._id,
        performedByName: req.user.name,
        details: `Status updated from ${lead.status} to ${status}`,
        timestamp: new Date()
      });
      lead.status = status;
    }

    if (assignedTo !== undefined) {
      const newAssigneeId = assignedTo ? assignedTo : null;
      if (String(lead.assignedTo) !== String(newAssigneeId)) {
        let assigneeName = 'None';
        if (newAssigneeId) {
          const u = await User.findById(newAssigneeId);
          assigneeName = u ? u.name : 'User';
        }
        lead.activities.push({
          action: 'Reassigned',
          performedBy: req.user._id,
          performedByName: req.user.name,
          details: `Lead assignment changed to ${assigneeName}`,
          timestamp: new Date()
        });
        lead.assignedTo = newAssigneeId;
        lead.assignedAt = newAssigneeId ? new Date() : null;
      }
    }

    await lead.save();

    const populatedLead = await Lead.findById(lead._id).populate('assignedTo', 'name email');

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Lead updated successfully',
      data: { lead: populatedLead }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete Lead
 * @route DELETE /api/v1/admin/leads/:id
 * @access Private (CRM_ADMIN)
 */
const deleteLead = async (req, res, next) => {
  try {
    const lead = await Lead.findOneAndDelete({ _id: req.params.id, tenantId: req.tenantId });
    if (!lead) {
      return next(new AppError('Lead not found.', 404));
    }
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Lead deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Bulk Import / Sample Leads Generator
 * @route POST /api/v1/admin/leads/import
 * @access Private (CRM_ADMIN)
 */
const importSampleLeads = async (req, res, next) => {
  try {
    const sampleBatch = [
      {
        tenantId: req.tenantId,
        name: 'Aarav Mehta',
        mobile: '9820011223',
        phone: '9820011223',
        email: 'aarav@solarfusion.in',
        serviceRequired: 'Website & App Development',
        status: 'PENDING',
        notes: 'Inquired for e-commerce website with payment gateway.',
        activities: [{ action: 'Imported', performedBy: req.user._id, performedByName: req.user.name, details: 'Batch imported' }]
      },
      {
        tenantId: req.tenantId,
        name: 'Pooja Sharma',
        mobile: '9819922334',
        phone: '9819922334',
        email: 'pooja@fintechpoint.com',
        serviceRequired: 'GST & Business Registration',
        status: 'FOLLOW_UP',
        followUpDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
        notes: 'Needs private limited company incorporation quote.',
        activities: [{ action: 'Imported', performedBy: req.user._id, performedByName: req.user.name, details: 'Batch imported' }]
      },
      {
        tenantId: req.tenantId,
        name: 'Vikram Joshi',
        mobile: '9833344556',
        phone: '9833344556',
        email: 'vikram@greenvalley.org',
        serviceRequired: 'Digital Marketing & SEO',
        status: 'PENDING',
        notes: 'Looking for Google Ads and local SEO management.',
        activities: [{ action: 'Imported', performedBy: req.user._id, performedByName: req.user.name, details: 'Batch imported' }]
      },
      {
        tenantId: req.tenantId,
        name: 'Deepak Roy',
        mobile: '9844455667',
        phone: '9844455667',
        email: 'deepak@royindustries.com',
        serviceRequired: 'CRM & ERP Software Setup',
        status: 'CLOSED_WON',
        notes: 'Deal finalized and advance token received.',
        activities: [{ action: 'Imported', performedBy: req.user._id, performedByName: req.user.name, details: 'Batch imported' }]
      }
    ];

    const inserted = await Lead.insertMany(sampleBatch);

    return sendSuccess(res, {
      statusCode: 201,
      message: `Successfully imported ${inserted.length} sample client leads!`,
      data: { count: inserted.length }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Download Sample Excel Template (.xlsx)
 * @route GET /api/v1/admin/leads/sample-excel
 * @access Private (CRM_ADMIN)
 */
const downloadSampleExcel = (req, res, next) => {
  try {
    const xlsx = require('xlsx');

    const sampleRows = [
      {
        'Client Name': 'Rahul Sharma',
        'Mobile': '9876543210',
        'Email': 'rahul.sharma@example.com',
        'Service Required': 'Website & App Development',
        'Notes': 'Needs e-commerce web platform quotation'
      },
      {
        'Client Name': 'Pooja Patel',
        'Mobile': '9823456789',
        'Email': 'pooja.patel@example.com',
        'Service Required': 'GST & Company Registration',
        'Notes': 'Requires Pvt Ltd incorporation'
      },
      {
        'Client Name': 'Amit Verma',
        'Mobile': '9812345678',
        'Email': '',
        'Service Required': 'Commercial Solar Installation',
        'Notes': 'Inquired about rooftop solar for factory'
      }
    ];

    const worksheet = xlsx.utils.json_to_sheet(sampleRows);
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Leads Template');

    const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="leads_sample_template.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return res.send(buffer);
  } catch (error) {
    next(error);
  }
};

/**
 * Bulk Import Leads from JSON Array (e.g. parsed from Excel on Frontend)
 * @route POST /api/v1/admin/leads/bulk-import
 * @access Private (CRM_ADMIN)
 */
const bulkImportLeads = async (req, res, next) => {
  try {
    const { leads, assignedTo, groupName } = req.body;

    if (!Array.isArray(leads) || leads.length === 0) {
      return next(new AppError('Please provide an array of leads to import.', 400));
    }

    let targetUser = null;
    if (assignedTo && assignedTo !== 'unassign') {
      targetUser = await User.findOne({ _id: assignedTo, tenantId: req.tenantId });
    }

    // Plans have UNLIMITED leads - quota applies ONLY to team member seats
    // Format and sanitize rows (ONLY mobile/number is mandatory)
    const formattedLeads = [];
    for (const item of leads) {
      const mobile = item.mobile || item.phone || item['Mobile'] || item['Mobile Number'] || item['Phone'] || item['Number'];
      const name = item.name || item['Client Name'] || item['Name'] || item['clientName'] || (mobile ? `Client ${String(mobile).trim()}` : '');
      const email = item.email || item['Email'] || item['Email Address'] || '';
      const serviceRequired = item.serviceRequired || item['Service Required'] || item['Service'] || 'General Inquiry';
      const notes = item.notes || item['Notes'] || item['Remark'] || item['remarks'] || '';
      const rowGroup = item.groupName || item['Group'] || groupName || '';

      if (mobile) {
        formattedLeads.push({
          tenantId: req.tenantId,
          name: String(name).trim(),
          mobile: String(mobile).trim(),
          phone: String(mobile).trim(),
          email: String(email).trim().toLowerCase(),
          serviceRequired: String(serviceRequired).trim(),
          groupName: String(rowGroup).trim(),
          status: 'PENDING',
          assignedTo: targetUser ? targetUser._id : null,
          assignedAt: targetUser ? new Date() : null,
          notes: String(notes).trim(),
          activities: [
            {
              action: 'Excel Imported',
              performedBy: req.user._id,
              performedByName: req.user.name,
              details: `Imported via Excel spreadsheet upload${targetUser ? ` and assigned to ${targetUser.name}` : ''}`,
              timestamp: new Date()
            }
          ]
        });
      }
    }

    if (formattedLeads.length === 0) {
      return next(new AppError('No valid leads found. Each row must have at least a Mobile Number.', 400));
    }

    // Insert in batches of 1000 to handle 10,000+ leads smoothly without BSON size/timeout issues
    const BATCH_SIZE = 1000;
    let totalInserted = 0;
    for (let i = 0; i < formattedLeads.length; i += BATCH_SIZE) {
      const batch = formattedLeads.slice(i, i + BATCH_SIZE);
      const insertedBatch = await Lead.insertMany(batch, { ordered: false });
      totalInserted += insertedBatch.length;
    }

    return sendSuccess(res, {
      statusCode: 201,
      message: `${totalInserted} leads imported successfully!`,
      data: { importedCount: totalInserted }
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: `Successfully imported ${inserted.length} client leads from spreadsheet!`,
      data: { count: inserted.length }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Upload and Import Excel File directly
 * @route POST /api/v1/admin/leads/upload-excel
 * @access Private (CRM_ADMIN)
 */
const uploadExcelLeads = async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return next(new AppError('Please attach an Excel file (.xlsx or .csv) to upload.', 400));
    }

    const xlsx = require('xlsx');
    const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[firstSheetName];
    const rawRows = xlsx.utils.sheet_to_json(sheet);

    // Delegate to bulk import logic
    req.body.leads = rawRows;
    return bulkImportLeads(req, res, next);
  } catch (error) {
    next(error);
  }
};

const DEFAULT_SERVICES = [
  { name: 'Website & Web Application Development', description: 'Custom responsive web portals, SaaS platforms, and eCommerce development' },
  { name: 'Mobile App Development (iOS & Android)', description: 'Native and cross-platform Flutter/React Native mobile applications' },
  { name: 'Digital Marketing & SEO', description: 'Search engine optimization, lead gen campaigns, and social media marketing' },
  { name: 'Cloud Infrastructure & DevOps', description: 'AWS, Azure, and Google Cloud hosting, architecture, and CI/CD pipelines' },
  { name: 'Custom CRM & ERP Software', description: 'Enterprise resource planning and multi-tenant sales CRM systems' }
];

const getServices = async (req, res, next) => {
  try {
    const tenant = req.tenant;
    const services = tenant.services && tenant.services.length > 0 ? tenant.services : DEFAULT_SERVICES;
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Services retrieved successfully',
      data: { services }
    });
  } catch (error) {
    next(error);
  }
};

const addService = async (req, res, next) => {
  try {
    const { name, description, price } = req.body;
    if (!name || !name.trim()) {
      return next(new AppError('Service/Product name is required.', 400));
    }
    const tenant = req.tenant;
    if (!tenant.services) tenant.services = [];
    if (tenant.services.some(s => s.name.toLowerCase() === name.trim().toLowerCase())) {
      return next(new AppError('A service with this name already exists.', 400));
    }
    tenant.services.push({
      name: name.trim(),
      description: (description || '').trim(),
      price: Number(price) || 0
    });
    await tenant.save();
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Service/Product added successfully',
      data: { services: tenant.services }
    });
  } catch (error) {
    next(error);
  }
};

const deleteService = async (req, res, next) => {
  try {
    const { name } = req.params;
    const tenant = req.tenant;
    if (!tenant.services) tenant.services = [];
    tenant.services = tenant.services.filter(s => s.name.toLowerCase() !== decodeURIComponent(name).toLowerCase());
    await tenant.save();
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Service removed successfully',
      data: { services: tenant.services }
    });
  } catch (error) {
    next(error);
  }
};

const exportLeadsToExcel = async (req, res, next) => {
  try {
    const xlsx = require('xlsx');
    const leads = await Lead.find({ tenantId: req.tenantId })
      .populate('assignedTo', 'name email phone')
      .sort({ createdAt: -1 });

    const rows = leads.map(l => ({
      'Client Name': l.name,
      'Mobile Number': l.mobile || l.phone,
      'Email': l.email || '-',
      'Service Required': l.serviceRequired,
      'Status': l.status,
      'Assigned Telecaller': l.assignedTo ? l.assignedTo.name : 'Unassigned',
      'Assigned Email': l.assignedTo ? l.assignedTo.email : '-',
      'Next Follow-Up Date': l.followUpDate ? new Date(l.followUpDate).toLocaleDateString() : 'Not scheduled',
      'Latest Notes': l.notes ? l.notes.split('\n').pop() : '',
      'Created Date': new Date(l.createdAt).toLocaleDateString()
    }));

    const worksheet = xlsx.utils.json_to_sheet(rows);
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Leads');

    const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', 'attachment; filename="leads_export.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
};

/**
 * Add Follow-up & Discussion by CRM Admin
 * @route POST /api/v1/admin/leads/:id/follow-up
 * @access Private (CRM_ADMIN)
 */
const addLeadFollowUp = async (req, res, next) => {
  try {
    const { status, followUpDate, remark, message, callOutcome } = req.body;
    const finalMessage = message || remark || '';

    const lead = await Lead.findOne({
      _id: req.params.id,
      tenantId: req.tenantId
    });

    if (!lead) {
      return next(new AppError('Lead not found.', 404));
    }

    const previousStatus = lead.status;
    let actionDescription = [];

    // Automatically transition to FOLLOW_UP if currently PENDING and adding follow-up/scheduling
    const targetStatus = status || (lead.status === 'PENDING' ? 'FOLLOW_UP' : lead.status);

    if (targetStatus && targetStatus !== previousStatus) {
      lead.status = targetStatus;
      actionDescription.push(`Status changed from ${previousStatus} to ${targetStatus}`);
    }

    if (followUpDate) {
      lead.followUpDate = new Date(followUpDate);
      actionDescription.push(`Follow-up scheduled: ${new Date(followUpDate).toLocaleDateString()}`);
    }

    if (finalMessage) {
      lead.notes = `${lead.notes ? `${lead.notes}\n` : ''}[${new Date().toLocaleDateString()} - ${req.user.name} (Admin)]: ${finalMessage}`;
      actionDescription.push(`Message: "${finalMessage}"`);
    }

    if (callOutcome) {
      actionDescription.push(`Call Outcome: ${callOutcome}`);
    }

    lead.activities.unshift({
      action: status && status !== previousStatus ? `Status: ${status}` : 'Follow-up Added',
      performedBy: req.user._id,
      performedByName: req.user.name,
      performedByRole: req.user.designation || 'CRM Admin',
      message: finalMessage,
      callOutcome: callOutcome || '',
      followUpDate: followUpDate ? new Date(followUpDate) : null,
      details: actionDescription.join(' | ') || 'Follow-up recorded by Admin.',
      timestamp: new Date()
    });

    await lead.save();

    const populatedLead = await Lead.findById(lead._id)
      .populate('assignedTo', 'name email designation phone')
      .populate('activities.performedBy', 'name email designation');

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Follow-up saved successfully!',
      data: { lead: populatedLead }
    });
  } catch (error) {
    next(error);
  }
};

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
 * Get Dynamic Pipeline Settings (Lead Statuses & Call Outcomes)
 * @route GET /api/v1/admin/pipeline-settings
 * @access Private (CRM_ADMIN)
 */
const getPipelineSettings = async (req, res, next) => {
  try {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) {
      return next(new AppError('Tenant organization not found', 404));
    }

    if (!tenant.pipelineSettings || !tenant.pipelineSettings.leadStatuses || tenant.pipelineSettings.leadStatuses.length === 0) {
      tenant.pipelineSettings = {
        leadStatuses: DEFAULT_LEAD_STATUSES,
        callOutcomes: DEFAULT_CALL_OUTCOMES
      };
      await tenant.save();
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Pipeline settings retrieved successfully',
      data: {
        leadStatuses: tenant.pipelineSettings.leadStatuses,
        callOutcomes: tenant.pipelineSettings.callOutcomes
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Add Custom Lead Status
 * @route POST /api/v1/admin/pipeline-settings/statuses
 * @access Private (CRM_ADMIN)
 */
const addCustomStatus = async (req, res, next) => {
  try {
    const { name, label, category, color } = req.body;
    const finalLabel = (label || name || '').trim();
    if (!finalLabel) {
      return next(new AppError('Status name is required', 400));
    }

    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return next(new AppError('Tenant not found', 404));

    if (!tenant.pipelineSettings || !tenant.pipelineSettings.leadStatuses || tenant.pipelineSettings.leadStatuses.length === 0) {
      tenant.pipelineSettings = {
        leadStatuses: [...DEFAULT_LEAD_STATUSES],
        callOutcomes: [...DEFAULT_CALL_OUTCOMES]
      };
    }

    // Auto-generate clean programmatic code if not provided
    let formattedName = (name && name.trim())
      ? name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')
      : finalLabel.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

    if (!formattedName) {
      formattedName = `STATUS_${Date.now()}`;
    }

    const existing = tenant.pipelineSettings.leadStatuses.find(
      s => s.name === formattedName || s.label.toLowerCase() === finalLabel.toLowerCase()
    );
    if (existing) {
      return next(new AppError(`Status '${finalLabel}' already exists in your pipeline`, 409));
    }

    tenant.pipelineSettings.leadStatuses.push({
      name: formattedName,
      label: finalLabel,
      category: category || 'FOLLOW_UP',
      color: color || '#4f46e5',
      isDefault: false
    });

    await tenant.save();

    return sendSuccess(res, {
      statusCode: 201,
      message: `Status '${finalLabel}' added successfully!`,
      data: { leadStatuses: tenant.pipelineSettings.leadStatuses }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete Custom Lead Status
 * @route DELETE /api/v1/admin/pipeline-settings/statuses/:statusName
 * @access Private (CRM_ADMIN)
 */
const deleteCustomStatus = async (req, res, next) => {
  try {
    const { statusName } = req.params;
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return next(new AppError('Tenant not found', 404));

    if (['PENDING', 'FOLLOW_UP', 'CLOSED_WON'].includes(statusName)) {
      return next(new AppError(`Cannot delete core system status '${statusName}'.`, 400));
    }

    tenant.pipelineSettings.leadStatuses = tenant.pipelineSettings.leadStatuses.filter(
      s => s.name !== statusName
    );

    await tenant.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: `Status '${statusName}' removed successfully.`,
      data: { leadStatuses: tenant.pipelineSettings.leadStatuses }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Add Custom Call Outcome / Discussion Type
 * @route POST /api/v1/admin/pipeline-settings/outcomes
 * @access Private (CRM_ADMIN)
 */
const addCallOutcome = async (req, res, next) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return next(new AppError('Outcome title is required', 400));
    }

    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return next(new AppError('Tenant not found', 404));

    if (!tenant.pipelineSettings || !tenant.pipelineSettings.callOutcomes) {
      tenant.pipelineSettings = {
        leadStatuses: [...DEFAULT_LEAD_STATUSES],
        callOutcomes: [...DEFAULT_CALL_OUTCOMES]
      };
    }

    const trimmed = name.trim();
    if (tenant.pipelineSettings.callOutcomes.some(c => c.name.toLowerCase() === trimmed.toLowerCase())) {
      return next(new AppError('This outcome already exists.', 409));
    }

    tenant.pipelineSettings.callOutcomes.push({ name: trimmed });
    await tenant.save();

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Call outcome added successfully!',
      data: { callOutcomes: tenant.pipelineSettings.callOutcomes }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete Custom Call Outcome
 * @route DELETE /api/v1/admin/pipeline-settings/outcomes/:outcomeName
 * @access Private (CRM_ADMIN)
 */
const deleteCallOutcome = async (req, res, next) => {
  try {
    const { outcomeName } = req.params;
    const decodedName = decodeURIComponent(outcomeName);

    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return next(new AppError('Tenant not found', 404));

    tenant.pipelineSettings.callOutcomes = tenant.pipelineSettings.callOutcomes.filter(
      c => c.name !== decodedName
    );

    await tenant.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Outcome removed successfully.',
      data: { callOutcomes: tenant.pipelineSettings.callOutcomes }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Platform Dynamic Support Information (Helpline, WhatsApp, Email, Hours, FAQs)
 * @route GET /api/v1/admin/support
 * @access Private (CRM_ADMIN)
 */
const getSupportInfo = async (req, res, next) => {
  try {
    let settings = await PlatformSetting.findOne({ key: 'GLOBAL_CONFIG' });
    if (!settings) {
      settings = await PlatformSetting.create({ key: 'GLOBAL_CONFIG' });
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Support information retrieved successfully',
      data: {
        support: {
          phone: settings.supportPhone || '+91 98765 43210',
          whatsapp: settings.supportWhatsApp || '+91 98765 43210',
          email: settings.supportEmail || 'support@DigiCRM.in',
          emergencyPhone: settings.emergencyPhone || '+91 98111 22233',
          hours: settings.supportHours || 'Monday – Saturday: 9:30 AM – 7:00 PM IST',
          address: settings.supportAddress || 'DigiCRM HQ, Cyber City, Sector 62, Noida, NCR, India - 201309',
          notice: settings.supportNotice || 'Our technical support team is active and ready to assist you.',
          faqs: settings.faqs || []
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Submit New Support Ticket / Inquiry by Tenant Admin
 * @route POST /api/v1/admin/support/ticket
 * @access Private (CRM_ADMIN)
 */
const submitSupportTicket = async (req, res, next) => {
  try {
    const { subject, category, priority, message } = req.body;

    if (!subject || !message) {
      return next(new AppError('Subject and message details are required.', 400));
    }

    const ticketCount = await SupportTicket.countDocuments();
    const ticketNumber = `TKT-${1000 + ticketCount + 1}`;

    const tenant = req.tenant;

    const ticket = await SupportTicket.create({
      ticketNumber,
      tenantId: req.tenantId,
      userId: req.user._id,
      tenantName: tenant?.companyName || 'Business Organization',
      adminName: req.user.name,
      adminEmail: req.user.email,
      adminPhone: req.user.phone || '',
      subject: subject.trim(),
      category: category || 'Technical Issue',
      priority: priority || 'NORMAL',
      message: message.trim(),
      status: 'OPEN'
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: `Support request submitted successfully! Your Ticket ID is ${ticketNumber}.`,
      data: { ticket }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get My Submitted Support Tickets
 * @route GET /api/v1/admin/support/tickets
 * @access Private (CRM_ADMIN)
 */
const getMySupportTickets = async (req, res, next) => {
  try {
    const tickets = await SupportTicket.find({ tenantId: req.tenantId }).sort({ createdAt: -1 });

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Support tickets retrieved successfully',
      data: { tickets }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get CRM Admin Profile & Company Tenant Profile
 * @route GET /api/v1/admin/profile
 * @access Private (CRM_ADMIN)
 */
const getAdminProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const tenant = await Tenant.findById(req.tenantId).populate('subscription.plan');

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Admin profile retrieved successfully',
      data: {
        user,
        tenant
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update CRM Admin Profile & Company Details
 * @route PUT /api/v1/admin/profile
 * @access Private (CRM_ADMIN)
 */
const updateAdminProfile = async (req, res, next) => {
  try {
    const {
      name,
      email,
      phone,
      designation,
      companyName,
      companyEmail,
      companyPhone,
      companyAddress,
      logoUrl
    } = req.body;

    const user = await User.findById(req.user._id);
    const tenant = await Tenant.findById(req.tenantId);

    // If email is changing, verify no duplicate user exists
    if (email && email.toLowerCase() !== user.email.toLowerCase()) {
      const existingUser = await User.findOne({ email: email.toLowerCase() });
      if (existingUser) {
        return next(new AppError('An account with this email address already exists.', 409));
      }
      user.email = email.toLowerCase();
    }

    if (name) user.name = name.trim();
    if (phone !== undefined) user.phone = phone.trim();
    if (designation !== undefined) user.designation = designation.trim();
    await user.save();

    // Update Company Tenant Details
    if (companyName && companyName.trim() !== tenant.companyName) {
      const existingTenant = await Tenant.findOne({
        companyName: companyName.trim(),
        _id: { $ne: tenant._id }
      });
      if (existingTenant) {
        return next(new AppError('A company with this name is already registered.', 409));
      }
      tenant.companyName = companyName.trim();
    }

    if (companyEmail) tenant.email = companyEmail.trim();
    if (companyPhone) tenant.phone = companyPhone.trim();
    if (companyAddress !== undefined) tenant.address = companyAddress.trim();
    if (logoUrl !== undefined) tenant.logoUrl = logoUrl.trim();
    tenant.ownerName = user.name;
    await tenant.save();

    const populatedUser = await User.findById(user._id).populate('tenantId');

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Profile and company details updated successfully!',
      data: {
        user: populatedUser,
        tenant
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Change Admin Password
 * @route PUT /api/v1/admin/profile/password
 * @access Private (CRM_ADMIN)
 */
const changeAdminPassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return next(new AppError('Please provide both current and new password.', 400));
    }

    if (newPassword.length < 6) {
      return next(new AppError('New password must be at least 6 characters long.', 400));
    }

    const user = await User.findById(req.user._id).select('+password');
    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return next(new AppError('Current password is incorrect.', 400));
    }

    user.password = newPassword;
    await user.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Password changed successfully!'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create Razorpay Order for Subscription Plan Purchase
 * @route POST /api/v1/admin/subscription/create-order
 * @access Private (CRM_ADMIN)
 */
const createRazorpayOrder = async (req, res, next) => {
  try {
    const { planId } = req.body;
    if (!planId) {
      return next(new AppError('Plan ID is required.', 400));
    }

    const plan = await SubscriptionPlan.findOne({ _id: planId, isActive: true });
    if (!plan) {
      return next(new AppError('Subscription plan not found or inactive.', 404));
    }

    const Razorpay = require('razorpay');
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const amountInPaise = Math.round(Number(plan.price) * 100);
    if (amountInPaise <= 0) {
      return next(new AppError('Plan price must be greater than 0 for online payment.', 400));
    }

    const order = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt: `sub_${req.tenantId.toString().slice(-6)}_${Date.now()}`,
      notes: {
        tenantId: req.tenantId.toString(),
        planId: plan._id.toString(),
        planCode: plan.code
      }
    });

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Razorpay order created successfully',
      data: {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        plan: {
          _id: plan._id,
          name: plan.name,
          code: plan.code,
          price: plan.price,
          durationDays: plan.durationDays,
          maxUsers: plan.maxUsers
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Verify Razorpay Payment & Activate Subscription Plan
 * @route POST /api/v1/admin/subscription/verify-payment
 * @access Private (CRM_ADMIN)
 */
const verifyRazorpayPayment = async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, planId } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !planId) {
      return next(new AppError('Missing payment verification details.', 400));
    }

    const crypto = require('crypto');
    const generatedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (generatedSignature !== razorpay_signature) {
      return next(new AppError('Payment signature verification failed. Invalid payment.', 400));
    }

    const plan = await SubscriptionPlan.findById(planId);
    if (!plan) {
      return next(new AppError('Subscription plan not found.', 404));
    }

    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) {
      return next(new AppError('Organization not found.', 404));
    }

    const startDate = new Date();
    const endDate = new Date(startDate.getTime() + (plan.durationDays || 30) * 24 * 60 * 60 * 1000);

    tenant.subscription = {
      plan: plan._id,
      planName: plan.name,
      planCode: plan.code,
      status: 'ACTIVE',
      startDate,
      endDate,
      durationDays: plan.durationDays || 30,
      maxUsers: plan.maxUsers || 5,
      maxLeads: plan.maxLeads || 0
    };

    await tenant.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: `Payment verified! "${plan.name}" plan is now active.`,
      data: {
        subscription: tenant.subscription,
        paymentId: razorpay_payment_id
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Assign an entire Lead Group to an Employee
 * @route POST /api/v1/admin/leads/assign-group
 * @access Private (CRM_ADMIN)
 */
const assignGroupLeads = async (req, res, next) => {
  try {
    const { groupName, assignedTo } = req.body;
    if (!groupName || !groupName.trim()) {
      return next(new AppError('Group name is required.', 400));
    }

    let targetUser = null;
    if (assignedTo && assignedTo !== 'unassign') {
      targetUser = await User.findOne({ _id: assignedTo, tenantId: req.tenantId });
      if (!targetUser) {
        return next(new AppError('Assigned user not found.', 404));
      }
    }

    const result = await Lead.updateMany(
      { tenantId: req.tenantId, groupName: groupName.trim() },
      {
        $set: {
          assignedTo: targetUser ? targetUser._id : null,
          assignedAt: targetUser ? new Date() : null
        }
      }
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: `${result.modifiedCount} leads in group "${groupName}" ${targetUser ? `assigned to ${targetUser.name}` : 'unassigned'}.`,
      data: { modifiedCount: result.modifiedCount }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Monthly / Date-Range Employee Performance Report
 * @route GET /api/v1/admin/reports/employees
 * @access Private (CRM_ADMIN)
 */
const getEmployeeMonthlyReport = async (req, res, next) => {
  try {
    const { startDate, endDate, month } = req.query;
    let start, end;

    if (startDate && endDate) {
      start = new Date(startDate);
      end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
    } else if (month) {
      const [y, m] = month.split('-').map(Number);
      start = new Date(y, m - 1, 1);
      end = new Date(y, m, 0, 23, 59, 59, 999);
    } else {
      const now = new Date();
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    const employees = await User.find({ tenantId: req.tenantId, role: 'CRM_USER' }).select('name email designation target dailyCallTarget');
    const leads = await Lead.find({
      tenantId: req.tenantId,
      createdAt: { $gte: start, $lte: end }
    });

    const report = employees.map((emp) => {
      const empLeads = leads.filter((l) => l.assignedTo && l.assignedTo.toString() === emp._id.toString());
      const pendingLeads = empLeads.filter((l) => l.status === 'PENDING');
      const followUpLeads = empLeads.filter((l) => l.status === 'FOLLOW_UP');
      const wonLeads = empLeads.filter((l) => l.status === 'CLOSED_WON');
      const lostLeads = empLeads.filter((l) => l.status === 'CLOSED_LOST');
      const totalRevenue = wonLeads.reduce((sum, l) => sum + (Number(l.revenueReceived) || 0), 0);

      return {
        employee: emp,
        assignedCount: empLeads.length,
        pendingCount: pendingLeads.length,
        followUpCount: followUpLeads.length,
        wonCount: wonLeads.length,
        lostCount: lostLeads.length,
        revenueReceived: totalRevenue
      };
    });

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Employee report retrieved successfully',
      data: { report, startDate: start, endDate: end }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Setup Recurring UPI AutoPay Mandate (Razorpay Plans + Subscriptions API)
 * @route POST /api/v1/admin/subscription/setup-autopay
 * @access Private (CRM_ADMIN)
 */
const setupAutoPay = async (req, res, next) => {
  try {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant || !tenant.subscription?.plan) {
      return next(new AppError('Active paid subscription is required to enable AutoPay.', 400));
    }

    const plan = await SubscriptionPlan.findById(tenant.subscription.plan);
    if (!plan || Number(plan.price) <= 0 || ['FREE', 'FREE_TRIAL', 'TRIAL'].includes(plan.code)) {
      return next(new AppError('AutoPay is only available on paid plans.', 400));
    }

    const now = new Date();
    if (tenant.subscription.status === 'EXPIRED' || new Date(tenant.subscription.endDate) <= now) {
      return next(new AppError('Your subscription has expired. Please renew first to enable AutoPay.', 400));
    }

    const Razorpay = require('razorpay');
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const isHourly = plan.billingCycle === 'HOURLY';
    const isYearly = plan.billingCycle === 'YEARLY' || (plan.durationDays || 30) >= 365;
    const period = isHourly ? 'weekly' : isYearly ? 'yearly' : 'monthly';
    const cycleLabel = isHourly ? '1 Hour (Test)' : isYearly ? 'Yearly' : 'Monthly';

    const rzpPlan = await razorpay.plans.create({
      period,
      interval: 1,
      item: {
        name: `${plan.name} (${cycleLabel})`,
        amount: Math.round(Number(plan.price) * 100),
        currency: 'INR',
        description: `Auto-renewal for ${tenant.companyName}`
      },
      notes: { appPlanId: plan._id.toString(), tenantId: tenant._id.toString() }
    });

    const minStartUnix = Math.floor(Date.now() / 1000) + 180;
    const expiryUnix = Math.floor(new Date(tenant.subscription.endDate).getTime() / 1000);
    const secondsLeft = expiryUnix - Math.floor(Date.now() / 1000);
    const leadSeconds = secondsLeft > 3 * 86400 ? 86400 : secondsLeft > 2 * 86400 ? 43200 : 0;
    const startAt = Math.max(minStartUnix, expiryUnix - leadSeconds);

    const rzpSub = await razorpay.subscriptions.create({
      plan_id: rzpPlan.id,
      total_count: isHourly ? 2 : isYearly ? 5 : 12,
      quantity: 1,
      customer_notify: 1,
      start_at: startAt,
      addons: [
        {
          item: {
            name: 'UPI AutoPay Mandate Verification',
            amount: 100, // Exact ₹1 upfront verification (replaces default ₹5 fee)
            currency: 'INR'
          }
        }
      ],
      notes: {
        type: 'AUTOPAY_RENEWAL',
        tenantId: tenant._id.toString(),
        planId: plan._id.toString(),
        authAmount: '1',
        amount: String(plan.price)
      }
    });

    return sendSuccess(res, {
      statusCode: 200,
      message: 'AutoPay subscription mandate initialized',
      data: {
        mode: 'SUBSCRIPTION',
        subscriptionId: rzpSub.id,
        displayAmount: plan.price,
        cycleLabel,
        keyId: process.env.RAZORPAY_KEY_ID
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Verify Razorpay AutoPay Subscription Signature
 * @route POST /api/v1/admin/subscription/verify-autopay
 * @access Private (CRM_ADMIN)
 */
const verifyAutoPay = async (req, res, next) => {
  try {
    const { razorpay_subscription_id, subscriptionId, razorpay_order_id, orderId, razorpay_payment_id, razorpay_signature } = req.body;
    const effectiveSubId = razorpay_subscription_id || subscriptionId;
    const effectiveOrderId = razorpay_order_id || orderId;
    const cleanPayId = razorpay_payment_id;

    if (!effectiveSubId || !cleanPayId || !razorpay_signature) {
      return next(new AppError('Incomplete AutoPay verification payload.', 400));
    }

    const crypto = require('crypto');
    const PaymentRecord = require('../models/PaymentRecord');
    const secret = process.env.RAZORPAY_KEY_SECRET;

    const candidates = [
      `${cleanPayId}|${effectiveSubId}`,
      effectiveOrderId ? `${effectiveOrderId}|${cleanPayId}` : null,
      `${effectiveSubId}|${cleanPayId}`
    ].filter(Boolean);

    let verifiedVia = '';
    for (const payloadStr of candidates) {
      const sig = crypto.createHmac('sha256', secret).update(payloadStr).digest('hex');
      if (sig === razorpay_signature) {
        verifiedVia = payloadStr.startsWith(effectiveOrderId || '__') ? 'ORDER_SIGNATURE' : 'SIGNATURE';
        break;
      }
    }

    // Razorpay REST API Fallback if HMAC didn't match (e.g. addon invoice order_id mismatch)
    if (!verifiedVia) {
      const Razorpay = require('razorpay');
      const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: secret });
      const rzpPayment = await razorpay.payments.fetch(cleanPayId);
      if (rzpPayment && ['captured', 'authorized'].includes(rzpPayment.status)) {
        verifiedVia = 'RAZORPAY_API';
      }
    }

    const tenant = await Tenant.findById(req.tenantId);
    const plan = tenant?.subscription?.plan ? await SubscriptionPlan.findById(tenant.subscription.plan) : null;

    if (!verifiedVia) {
      await PaymentRecord.create({
        tenant: req.tenantId,
        businessName: tenant?.companyName || '',
        ownerName: tenant?.ownerName || '',
        email: tenant?.email || '',
        phone: tenant?.phone || '',
        type: 'AUTOPAY_VERIFICATION',
        status: 'FAILED',
        amount: 1,
        razorpayPaymentId: cleanPayId,
        razorpaySubscriptionId: effectiveSubId,
        verifiedVia: 'FAILED'
      });
      return next(new AppError('AutoPay mandate signature verification failed.', 400));
    }

    tenant.isAutoPayEnabled = true;
    tenant.autoPayStatus = 'ACTIVE';
    tenant.razorpaySubscriptionId = effectiveSubId;
    tenant.autoPayAmount = plan ? Number(plan.price) : 0;
    tenant.autoPayCycle = plan?.billingCycle === 'HOURLY' ? '1 Hour (Test)' : plan?.billingCycle === 'YEARLY' ? 'Yearly' : 'Monthly';
    tenant.autoPayFailureReason = '';
    await tenant.save();

    await PaymentRecord.findOneAndUpdate(
      { razorpayPaymentId: cleanPayId, type: 'AUTOPAY_VERIFICATION' },
      {
        tenant: tenant._id,
        plan: plan?._id || null,
        businessName: tenant.companyName || '',
        ownerName: tenant.ownerName || '',
        email: tenant.email || '',
        phone: tenant.phone || '',
        type: 'AUTOPAY_VERIFICATION',
        status: 'SUCCESS',
        amount: 1,
        planName: plan?.name || '',
        cycleLabel: tenant.autoPayCycle,
        razorpayPaymentId: cleanPayId,
        razorpayOrderId: effectiveOrderId || '',
        razorpaySubscriptionId: effectiveSubId,
        verifiedVia
      },
      { upsert: true, new: true }
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'UPI AutoPay Mandate activated successfully!',
      data: {
        isAutoPayEnabled: tenant.isAutoPayEnabled,
        autoPayStatus: tenant.autoPayStatus,
        razorpaySubscriptionId: tenant.razorpaySubscriptionId
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Cancel Razorpay AutoPay Mandate
 * @route POST /api/v1/admin/subscription/cancel-autopay
 * @access Private (CRM_ADMIN)
 */
const cancelAutoPay = async (req, res, next) => {
  try {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return next(new AppError('Organization not found', 404));

    if (tenant.razorpaySubscriptionId) {
      const Razorpay = require('razorpay');
      const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET
      });
      try {
        await razorpay.subscriptions.cancel(tenant.razorpaySubscriptionId);
      } catch (err) {
        console.error('Razorpay cancel warning:', err.message);
      }
    }

    tenant.isAutoPayEnabled = false;
    tenant.autoPayStatus = 'CANCELLED';
    tenant.razorpaySubscriptionId = null;
    await tenant.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: 'AutoPay mandate cancelled successfully.',
      data: { isAutoPayEnabled: false, autoPayStatus: 'CANCELLED' }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
