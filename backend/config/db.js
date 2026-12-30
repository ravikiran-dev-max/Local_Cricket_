const mongoose = require('mongoose');
const env = require('./env');

let supportsTransactions = false;

async function detectReplicaSet(connection) {
  try {
    const adminDb = connection.db.admin();
    const hello = await adminDb.command({ hello: 1 });
    supportsTransactions = Boolean(hello && (hello.setName || hello.msg === 'isdbgrid'));
  } catch {
    supportsTransactions = false;
  }
  return supportsTransactions;
}

async function connectDB(uri = env.mongoUri) {
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000
  });
  await detectReplicaSet(conn.connection);
  return conn;
}

function isTransactionSupported() {
  return supportsTransactions;
}

function setTransactionSupport(value) {
  supportsTransactions = Boolean(value);
}

module.exports = {
  connectDB,
  detectReplicaSet,
  isTransactionSupported,
  setTransactionSupport
};
