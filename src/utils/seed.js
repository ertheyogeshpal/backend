const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables from backend/.env
dotenv.config({ path: path.join(__dirname, '../../.env') });

const { User } = require('../models/User');

const seedData = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/shopkeeper_crm';
    console.log(`[Seed] Connecting to MongoDB: ${mongoUri}`);
    await mongoose.connect(mongoUri);
    console.log('[Seed] Connected to MongoDB.');

    // 1. Completely clear and drop all existing database data
    console.log('[Seed] Dropping existing database to ensure a clean slate...');
    await mongoose.connection.dropDatabase();
    console.log('[Seed] Database dropped & cleared successfully.');

    // 2. Read Super Admin credentials from environment variables
    const superAdminName = (process.env.SUPERADMIN_NAME || 'Super Admin').trim();
    const superAdminEmail = (process.env.SUPERADMIN_EMAIL || 'superadmincrm@gmail.com').trim().toLowerCase();
    const superAdminPassword = process.env.SUPERADMIN_PASSWORD || 'admin@123';
    const superAdminPhone = (process.env.SUPERADMIN_PHONE || '9999900000').trim();

    console.log(`[Seed] Creating Super Admin from env credentials (${superAdminEmail})...`);

    const superAdmin = await User.create({
      name: superAdminName,
      email: superAdminEmail,
      phone: superAdminPhone,
      password: superAdminPassword,
      role: 'SUPER_ADMIN',
      designation: 'Platform Administrator',
      tenantId: null,
      isActive: true
    });

    console.log('====================================================');
    console.log('✓ Database cleared & Super Admin seeded successfully:');
    console.log(`  ID:       ${superAdmin._id}`);
    console.log(`  Name:     ${superAdmin.name}`);
    console.log(`  Email:    ${superAdmin.email}`);
    console.log(`  Password: ${superAdminPassword}`);
    console.log(`  Role:     ${superAdmin.role}`);
    console.log('====================================================');
    console.log('[Seed] No dummy tenants, leads, or users created.');

    await mongoose.disconnect();
    console.log('[Seed] Disconnected from MongoDB.');
    process.exit(0);
  } catch (error) {
    console.error('[Seed Error] Failed to clear database and seed Super Admin:', error);
    process.exit(1);
  }
};

seedData();
