const { User } = require('../models/User');
const { Tenant } = require('../models/Tenant');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const { Lead } = require('../models/Lead');
const PlatformSetting = require('../models/PlatformSetting');
const SupportTicket = require('../models/SupportTicket');
const AppError = require('../utils/appError');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * Platform Dashboard Statistics for SuperAdmin
 * @route GET /api/v1/super-admin/dashboard
 * @access Private (SUPER_ADMIN)
 */
const getDashboardStats = async (req, res, next) => {
  try {
    const totalTenants = await Tenant.countDocuments();
    const activeTenants = await Tenant.countDocuments({
      'subscription.status': { $in: ['ACTIVE', 'TRIAL'] }
    });
    const totalUsers = await User.countDocuments({ role: { $ne: 'SUPER_ADMIN' } });
    const totalLeads = await Lead.countDocuments();
    const totalPlans = await SubscriptionPlan.countDocuments({ isActive: true });

    // Calculate revenue from tenants with assigned plans
    const tenantsWithPlans = await Tenant.find({ 'subscription.plan': { $ne: null } })
      .populate('subscription.plan', 'name code price billingCycle');

    let totalRevenue = 0;
    let activeRevenue = 0;
    const planRevenueMap = {};

    for (const t of tenantsWithPlans) {
      const plan = t.subscription?.plan;
      if (!plan) continue;
      const price = Number(plan.price) || 0;
      totalRevenue += price;
      if (['ACTIVE', 'TRIAL'].includes(t.subscription?.status)) {
        activeRevenue += price;
      }

      const key = plan._id.toString();
      if (!planRevenueMap[key]) {
        planRevenueMap[key] = {
          planId: key,
          planName: plan.name,
          planCode: plan.code,
          billingCycle: plan.billingCycle || 'MONTHLY',
          price,
          soldCount: 0,
          revenue: 0
        };
      }
      planRevenueMap[key].soldCount += 1;
      planRevenueMap[key].revenue += price;
    }

    const revenueByPlan = Object.values(planRevenueMap).sort((a, b) => b.revenue - a.revenue);

    // Recent 5 registered tenants
    const recentTenants = await Tenant.find()
      .populate('subscription.plan', 'name code price')
      .sort({ createdAt: -1 })
      .limit(5);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'SuperAdmin platform statistics retrieved successfully',
      data: {
        stats: {
          totalTenants,
          activeTenants,
          totalUsers,
          totalLeads,
          totalPlans,
          totalRevenue,
          activeRevenue
        },
        revenueByPlan,
        recentTenants
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get All Tenants (CRM Admins)
 * @route GET /api/v1/super-admin/tenants
 * @access Private (SUPER_ADMIN)
 */
const getAllTenants = async (req, res, next) => {
  try {
    const { search, status } = req.query;

    const filter = {};
    if (status) {
      filter['subscription.status'] = status;
    }
    if (search) {
      filter.$or = [
        { companyName: { $regex: search, $options: 'i' } },
        { ownerName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } }
      ];
    }

    const tenants = await Tenant.find(filter)
      .populate('subscription.plan')
      .sort({ createdAt: -1 });

    // Also fetch user counts and lead counts per tenant
    const tenantsWithCounts = await Promise.all(
      tenants.map(async (t) => {
        const userCount = await User.countDocuments({ tenantId: t._id, role: 'CRM_USER' });
        const leadCount = await Lead.countDocuments({ tenantId: t._id });
        return {
          ...t.toObject(),
          stats: { userCount, leadCount }
        };
      })
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Tenants list retrieved successfully',
      data: { tenants: tenantsWithCounts }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create a new Tenant & Tenant CRM Admin User simultaneously
 * @route POST /api/v1/super-admin/tenants
 * @access Private (SUPER_ADMIN)
 */
const createTenant = async (req, res, next) => {
  try {
    const {
      companyName,
      ownerName,
      email,
      phone,
      address,
      adminPassword,
      planId
    } = req.body;

    if (!companyName || !ownerName || !email || !phone || !adminPassword) {
      return next(new AppError('Please provide company name, owner name, email, phone, and admin password.', 400));
    }

    // Check if email already exists
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return next(new AppError(`A user with email ${email} already exists.`, 409));
    }

    // Fetch subscription plan if provided
    let plan = null;
    if (planId) {
      plan = await SubscriptionPlan.findById(planId);
    }
    if (!plan) {
      plan = await SubscriptionPlan.findOne({ code: 'PRO' }) || await SubscriptionPlan.findOne();
    }

    const durationDays = plan ? plan.durationDays : 30;
    const maxUsers = plan ? plan.maxUsers : 5;
    const maxLeads = plan ? plan.maxLeads : 0;

    const startDate = new Date();
    const endDate = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    // 1. Create Tenant
    const tenant = await Tenant.create({
      companyName,
      ownerName,
      email: email.toLowerCase(),
      phone,
      address: address || '',
      subscription: {
        plan: plan ? plan._id : null,
        planName: plan ? plan.name : 'Standard Trial',
        status: 'ACTIVE',
        startDate,
        endDate,
        maxUsers,
        maxLeads
      },
      isActive: true
    });

    // 2. Create CRM_ADMIN User for this tenant
    const adminUser = await User.create({
      name: ownerName,
      email: email.toLowerCase(),
      phone,
      password: adminPassword,
      role: 'CRM_ADMIN',
      tenantId: tenant._id,
      designation: 'Owner / CRM Administrator',
      isActive: true
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Tenant and CRM Administrator created successfully',
      data: {
        tenant,
        adminUser: {
          _id: adminUser._id,
          name: adminUser.name,
          email: adminUser.email,
          role: adminUser.role,
          tenantId: adminUser.tenantId
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update Tenant details or status
 * @route PUT /api/v1/super-admin/tenants/:id
 * @access Private (SUPER_ADMIN)
 */
const updateTenant = async (req, res, next) => {
  try {
    const { companyName, ownerName, email, phone, address, isActive } = req.body;

    const tenant = await Tenant.findByIdAndUpdate(
      req.params.id,
      {
        ...(companyName && { companyName }),
        ...(ownerName && { ownerName }),
        ...(email && { email: email.toLowerCase() }),
        ...(phone && { phone }),
        ...(address !== undefined && { address }),
        ...(isActive !== undefined && { isActive })
      },
      { new: true, runValidators: true }
    );

    if (!tenant) {
      return next(new AppError('Tenant not found', 404));
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Tenant updated successfully',
      data: { tenant }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Assign or Renew Tenant Subscription
 * @route POST /api/v1/super-admin/tenants/:id/subscription
 * @access Private (SUPER_ADMIN)
 */
const assignSubscription = async (req, res, next) => {
  try {
    const { planId, status, customDays, customMaxUsers, customMaxLeads } = req.body;

    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) {
      return next(new AppError('Tenant not found', 404));
    }

    let planName = tenant.subscription.planName;
    let durationDays = 30;
    let maxUsers = tenant.subscription.maxUsers;
    let maxLeads = tenant.subscription.maxLeads;

    if (planId) {
      const plan = await SubscriptionPlan.findById(planId);
      if (plan) {
        planName = plan.name;
        durationDays = customDays || plan.durationDays;
        maxUsers = customMaxUsers || plan.maxUsers;
        maxLeads = customMaxLeads || plan.maxLeads;
      }
    }

    const startDate = new Date();
    const endDate = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    tenant.subscription = {
      plan: planId || tenant.subscription.plan,
      planName,
      status: status || 'ACTIVE',
      startDate,
      endDate,
      maxUsers,
      maxLeads
    };

    await tenant.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: `Subscription for ${tenant.companyName} updated successfully`,
      data: { tenant }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Subscription Plans Management
 * @route GET /api/v1/super-admin/plans
 * @access Private (SUPER_ADMIN)
 */
const getAllPlans = async (req, res, next) => {
  try {
    const plans = await SubscriptionPlan.find().sort({ price: 1 });
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Subscription plans retrieved successfully',
      data: { plans }
    });
  } catch (error) {
    next(error);
  }
};

const createPlan = async (req, res, next) => {
  try {
    const { name, code, description, price, mrp, durationDays, billingCycle, maxUsers, features } = req.body;

    const planFeatures = Array.isArray(features) ? [...features] : [];
    if (!planFeatures.some(f => f.toLowerCase().includes('unlimited lead'))) {
      planFeatures.unshift('Unlimited Client Leads');
    }

    const calculatedMrp = mrp && Number(mrp) > 0 ? Number(mrp) : Number(price);
    const calculatedDuration = durationDays ? Number(durationDays) : (billingCycle === 'YEARLY' ? 365 : 30);
    const calculatedCycle = billingCycle || (calculatedDuration >= 365 ? 'YEARLY' : 'MONTHLY');

    const plan = await SubscriptionPlan.create({
      name,
      code,
      description,
      mrp: calculatedMrp,
      price: Number(price),
      billingCycle: calculatedCycle,
      durationDays: calculatedDuration,
      maxUsers: maxUsers || 5,
      maxLeads: 0, // 0 = Unlimited leads
      features: planFeatures,
      isActive: true
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Subscription plan created successfully',
      data: { plan }
    });
  } catch (error) {
    next(error);
  }
};

const updatePlan = async (req, res, next) => {
  try {
    const plan = await SubscriptionPlan.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    if (!plan) {
      return next(new AppError('Subscription plan not found', 404));
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Subscription plan updated successfully',
      data: { plan }
    });
  } catch (error) {
    next(error);
  }
};

const deletePlan = async (req, res, next) => {
  try {
    const plan = await SubscriptionPlan.findByIdAndDelete(req.params.id);
    if (!plan) {
      return next(new AppError('Subscription plan not found', 404));
    }
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Subscription plan deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

const DEFAULT_FAQS = [
  {
    question: 'How do I assign client leads to telecallers / sales agents?',
    answer: 'Navigate to "Leads & Assignments" from the sidebar. You can assign single leads by clicking "+ Assign" or "Change" in the Assigned Agent column, or select multiple leads using checkboxes and use the bulk assign dropdown at the top.',
    category: 'Lead Management'
  },
  {
    question: 'Can I reassign a lead to another employee if someone is on leave?',
    answer: 'Yes! Simply click "Change" or "Reassign" on any lead row. Select another team member from the dropdown, optionally add a transfer reason note, and confirm. All prior discussion notes and call logs remain intact.',
    category: 'Lead Management'
  },
  {
    question: 'Are there any limits on the number of client leads we can store?',
    answer: 'No! Lead inquiries and customer history are 100% unlimited across all subscription tiers. Plans only manage the number of active team members.',
    category: 'Subscription & Quota'
  },
  {
    question: 'How can I customize lead pipeline stages and call outcomes?',
    answer: 'Go to "Status & Outcomes" in the sidebar. You can create custom lead stages, assign them to categories (Pending, Follow Up, Closed Won, Closed Lost), and select distinct badge colors.',
    category: 'Customization'
  },
  {
    question: 'How do I import hundreds of customer leads at once?',
    answer: 'In "Leads & Assignments", click "Import Excel Leads". Download our standard sample Excel template, paste your client contact details, and upload the file.',
    category: 'Data Import'
  }
];

/**
 * Super Admin: Get Dynamic Support Contact & FAQs
 */
const getSupportSettings = async (req, res, next) => {
  try {
    let settings = await PlatformSetting.findOne({ key: 'GLOBAL_CONFIG' });
    if (!settings) {
      settings = await PlatformSetting.create({
        key: 'GLOBAL_CONFIG',
        faqs: DEFAULT_FAQS
      });
    }
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Support settings retrieved successfully',
      data: { settings }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Super Admin: Update Dynamic Support Contact & FAQs
 */
const updateSupportSettings = async (req, res, next) => {
  try {
    const {
      supportPhone,
      supportWhatsApp,
      supportEmail,
      emergencyPhone,
      supportHours,
      supportAddress,
      supportNotice,
      faqs
    } = req.body;

    let settings = await PlatformSetting.findOne({ key: 'GLOBAL_CONFIG' });
    if (!settings) {
      settings = new PlatformSetting({ key: 'GLOBAL_CONFIG', faqs: DEFAULT_FAQS });
    }

    if (supportPhone !== undefined) settings.supportPhone = supportPhone.trim();
    if (supportWhatsApp !== undefined) settings.supportWhatsApp = supportWhatsApp.trim();
    if (supportEmail !== undefined) settings.supportEmail = supportEmail.trim();
    if (emergencyPhone !== undefined) settings.emergencyPhone = emergencyPhone.trim();
    if (supportHours !== undefined) settings.supportHours = supportHours.trim();
    if (supportAddress !== undefined) settings.supportAddress = supportAddress.trim();
    if (supportNotice !== undefined) settings.supportNotice = supportNotice.trim();
    if (Array.isArray(faqs)) settings.faqs = faqs;

    await settings.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Support contact details and FAQs updated successfully!',
      data: { settings }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Super Admin: Get All Tenant Support Tickets
 */
const getAllSupportTickets = async (req, res, next) => {
  try {
    const { status, category, search } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (category) filter.category = category;
    if (search) {
      filter.$or = [
        { ticketNumber: { $regex: search, $options: 'i' } },
        { subject: { $regex: search, $options: 'i' } },
        { tenantName: { $regex: search, $options: 'i' } },
        { adminName: { $regex: search, $options: 'i' } },
        { adminEmail: { $regex: search, $options: 'i' } }
      ];
    }

    const tickets = await SupportTicket.find(filter).sort({ createdAt: -1 });

    const counts = {
      total: await SupportTicket.countDocuments(),
      open: await SupportTicket.countDocuments({ status: 'OPEN' }),
      inProgress: await SupportTicket.countDocuments({ status: 'IN_PROGRESS' }),
      resolved: await SupportTicket.countDocuments({ status: 'RESOLVED' })
    };

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Support tickets retrieved successfully',
      data: { tickets, counts }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Super Admin: Update Support Ticket Status & Add Reply
 */
const updateSupportTicket = async (req, res, next) => {
  try {
    const { status, resolutionReply } = req.body;
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) {
      return next(new AppError('Support ticket not found', 404));
    }

    if (status) ticket.status = status;
    if (resolutionReply !== undefined) ticket.resolutionReply = resolutionReply;
    if (status === 'RESOLVED' && !ticket.resolvedAt) {
      ticket.resolvedAt = new Date();
    }

    await ticket.save();

    return sendSuccess(res, {
      statusCode: 200,
      message: `Ticket ${ticket.ticketNumber} updated successfully`,
      data: { ticket }
    });
  } catch (error) {
    next(error);
  }
};

const getDemoRequests = async (req, res, next) => {
  try {
    const DemoRequest = require('../models/DemoRequest');
    const demoRequests = await DemoRequest.find().sort({ createdAt: -1 });
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Demo requests retrieved successfully',
      data: { demoRequests }
    });
  } catch (error) {
    next(error);
  }
};

const updateDemoRequest = async (req, res, next) => {
  try {
    const DemoRequest = require('../models/DemoRequest');
    const { status, notes } = req.body;
    const demo = await DemoRequest.findByIdAndUpdate(
      req.params.id,
      { ...(status && { status }), ...(notes !== undefined && { notes }) },
      { new: true }
    );
    if (!demo) {
      return next(new AppError('Demo request not found', 404));
    }
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Demo request updated successfully',
      data: { demo }
    });
  } catch (error) {
    next(error);
  }
};

const getPurchaseRequests = async (req, res, next) => {
  try {
    const PurchaseRequest = require('../models/PurchaseRequest');
    const purchases = await PurchaseRequest.find().sort({ createdAt: -1 });
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Purchase requests retrieved successfully',
      data: { purchases }
    });
  } catch (error) {
    next(error);
  }
};

const updatePurchaseRequest = async (req, res, next) => {
  try {
    const PurchaseRequest = require('../models/PurchaseRequest');
    const { status } = req.body;
    const purchase = await PurchaseRequest.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!purchase) return next(new AppError('Purchase request not found', 404));
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Purchase status updated',
      data: { purchase }
    });
  } catch (error) {
    next(error);
  }
};

const getPlatformAnalytics = async (req, res, next) => {
  try {
    const PurchaseRequest = require('../models/PurchaseRequest');
    const { startDate, endDate } = req.query;

    const end = endDate ? new Date(endDate) : new Date();
    end.setHours(23, 59, 59, 999);
    const start = startDate ? new Date(startDate) : new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);

    // 1. Day-wise Sales (from PurchaseRequest + Tenants created/subscribed in range)
    const purchases = await PurchaseRequest.find({
      createdAt: { $gte: start, $lte: end }
    }).sort({ createdAt: 1 });

    const salesMap = {};
    for (const p of purchases) {
      const key = new Date(p.createdAt).toISOString().slice(0, 10);
      if (!salesMap[key]) salesMap[key] = { date: key, count: 0, revenue: 0 };
      salesMap[key].count += 1;
      salesMap[key].revenue += Number(p.amount) || 0;
    }
    const dayWiseSales = Object.values(salesMap).sort((a, b) => a.date.localeCompare(b.date));

    // 2. Non-Renewal at least a week (expired >= 7 days ago)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const nonRenewedTenants = await Tenant.find({
      'subscription.endDate': { $lt: sevenDaysAgo }
    })
      .select('companyName ownerName phone email subscription createdAt')
      .sort({ 'subscription.endDate': -1 });

    const nonRenewalBuckets = {
      '7-15 Days': 0,
      '15-30 Days': 0,
      '30+ Days': 0
    };
    for (const t of nonRenewedTenants) {
      const daysExpired = Math.floor((Date.now() - new Date(t.subscription.endDate).getTime()) / (24 * 60 * 60 * 1000));
      if (daysExpired <= 15) nonRenewalBuckets['7-15 Days'] += 1;
      else if (daysExpired <= 30) nonRenewalBuckets['15-30 Days'] += 1;
      else nonRenewalBuckets['30+ Days'] += 1;
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Platform analytics retrieved successfully',
      data: {
        dayWiseSales,
        nonRenewedTenants,
        nonRenewalBuckets
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
