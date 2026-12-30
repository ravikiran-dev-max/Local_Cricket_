require('dotenv').config();
const http = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const env = require('./config/env');
const { connectDB } = require('./config/db');
const { bootstrapSuperAdmin } = require('./services/bootstrapAdmin');
const auctionEngine = require('./services/auctionEngine');
const app = require('./app');
const { initSocketIO } = require('./socket/socketHandler');

async function startServer() {
  await connectDB(env.mongoUri);
  const bootstrapStatus = await bootstrapSuperAdmin();
  console.log(`[LOCAL CRICKET] Super-admin bootstrap status: ${bootstrapStatus.status}`);

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        if (env.isOriginAllowed(origin)) return callback(null, true);
        return callback(new Error('Socket origin not allowed by CORS'));
      },
      credentials: true
    }
  });
  initSocketIO(io);

  server.listen(env.port, () => {
    console.log(`[LOCAL CRICKET] Backend running on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`[LOCAL CRICKET] Received ${signal}. Closing server gracefully...`);
    auctionEngine.clearAllAuctionTimers();
    io.close();
    server.close(async () => {
      try {
        await mongoose.disconnect();
      } finally {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[LOCAL CRICKET] Failed to start backend:', err.message);
  process.exit(1);
});
