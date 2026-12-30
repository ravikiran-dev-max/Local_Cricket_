const mongoose = require('mongoose');
const { isTransactionSupported } = require('../config/db');

async function runInTransaction(workFn) {
  if (!isTransactionSupported()) {
    return workFn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  runInTransaction
};
