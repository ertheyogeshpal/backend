const dotenv = require('dotenv');

// Load environment variables before anything else
dotenv.config();

const app = require('./app');
const connectDB = require('./config/db');

// Handle uncaught exceptions before starting the server
process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught Exception thrown:', err.name, err.message);
  console.error(err.stack);
  process.exit(1);
});

const PORT = process.env.PORT || 5000;

// Initialize Database connection and start HTTP server
const startServer = async () => {
  await connectDB();

  const server = app.listen(PORT, () => {
    console.log(
      `[Server] Shopkeeper & Vendor CRM Backend running in [${process.env.NODE_ENV || 'development'}] mode on port ${PORT}`
    );
    console.log(`[Server] Health check endpoint: http://localhost:${PORT}/api/v1/health`);
  });

  // Handle Unhandled Promise Rejections gracefully
  process.on('unhandledRejection', (err) => {
    console.error('[FATAL] Unhandled Rejection detected:', err.name, err.message);
    console.error(err.stack);
    console.log('[Server] Closing HTTP server and terminating gracefully...');
    server.close(() => {
      process.exit(1);
    });
  });

  // Handle OS process termination signals
  const gracefulShutdown = (signal) => {
    console.log(`[Server] ${signal} signal received: closing HTTP server.`);
    server.close(() => {
      console.log('[Server] HTTP server closed gracefully.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
};

startServer();
