require('dotenv').config();
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const { bootstrapSuperAdmin } = require('../services/bootstrapAdmin');

async function run() {
  await connectDB();
  const res = await bootstrapSuperAdmin();
  console.log('Super-admin bootstrap result:', res);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Bootstrap failed:', err.message);
  process.exit(1);
});
