require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();
const legacyAuditHook = require('./modules/warehouse/middleware/legacyAuditHook');
const LOCAL_DEV_JWT_SECRET = 'gie-inv-local-development-secret-change-before-production';

if (process.env.NODE_ENV !== 'test') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error('JWT_SECRET must be at least 32 characters');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET === LOCAL_DEV_JWT_SECRET) {
    console.error('The local development JWT secret cannot be used in production');
    process.exit(1);
  }
  if (!process.env.FRONTEND_URL) {
    console.error('FRONTEND_URL must be configured');
    process.exit(1);
  }
}

const sanitizeNoSql = (req, res, next) => {
  const sanitize = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key.includes('.')) delete value[key];
      else sanitize(value[key]);
    }
  };
  sanitize(req.body);
  sanitize(req.query);
  sanitize(req.params);
  next();
};
// Security
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    const allowedOrigins = String(process.env.FRONTEND_URL || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (!origin || process.env.NODE_ENV === 'test' || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin is not allowed by CORS'));
  },
  credentials: true,
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 5000 : 500,
  skip: (req) => req.method === 'POST' && /^\/reconciliations\/[^/]+\/scan$/.test(req.path),
  message: { success: false, message: 'Too many requests, please try again later.' },
});
app.use('/api/', limiter);

// Auth route gets stricter rate limit
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 100 : 20,
  message: { success: false, message: 'Too many login attempts.' },
});
app.use('/api/auth/login', authLimiter);

// Body parsing
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(sanitizeNoSql);
app.use(legacyAuditHook);

// Logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'development' ? 'dev' : 'combined'));
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'Garment ERP API is running',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health/ready', async (req, res) => {
  const checks = {
    database: mongoose.connection.readyState === 1,
    replica_set: false,
    indexes: false,
    migrations: false,
  };
  try {
    if (checks.database) {
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      checks.replica_set = Boolean(hello.setName && hello.isWritablePrimary);
      await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
      checks.indexes = true;
      checks.migrations = Boolean(await mongoose.connection.db
        .collection('schema_migrations')
        .findOne({ version: '20261201-m14-additive' }));
    }
  } catch (error) {
    console.error(`Readiness check failed: ${error.message}`);
  }
  const ready = Object.values(checks).every(Boolean);
  res.status(ready ? 200 : 503).json({
    success: ready,
    status: ready ? 'ready' : 'not_ready',
    checks,
  });
});

// Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/products', require('./routes/productRoutes'));
app.use('/api/catalogue', require('./routes/catalogueRoutes'));
app.use('/api/variants', require('./routes/variantRoutes'));
app.use('/api/customers', require('./routes/customerRoutes'));
app.use('/api/orders', require('./routes/orderRoutes'));
app.use('/api/pick', require('./routes/pickRoutes'));
app.use('/api/verification', require('./routes/verificationRoutes'));
app.use('/api/stock-in', require('./routes/stockInRoutes'));
app.use('/api/shortages', require('./routes/shortageRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/racks', require('./routes/rackRoutes'));
app.use('/api/reconciliations', require('./routes/reconciliationRoutes'));
app.use('/api/stock-ledger', require('./routes/stockLedgerRoutes'));
app.use('/api/public', require('./modules/shared/publicRoutes'));
app.use('/api/v1/factory/auth', require('./modules/factory/routes/authRoutes'));
app.use('/api/v1/factory/dashboard', require('./modules/factory/routes/dashboardRoutes'));
app.use('/api/v1/factory/masters', require('./modules/factory/routes/masterRoutes'));
app.use('/api/v1/factory/pos', require('./modules/factory/routes/poRoutes'));
app.use('/api/v1/factory/planning', require('./modules/factory/routes/planningRoutes'));
app.use('/api/v1/factory/materials', require('./modules/factory/routes/materialsRoutes'));
app.use('/api/v1/factory/cutting', require('./modules/factory/routes/cuttingRoutes'));
app.use('/api/v1/factory/flow', require('./modules/factory/routes/flowRoutes'));
app.use('/api/v1/factory/reports', require('./modules/factory/routes/reportsRoutes'));
app.use('/api/v1/factory/accounts', require('./modules/factory/routes/accountingRoutes'));
app.use('/api/v1/warehouse/grns', require('./modules/warehouse/routes/grnRoutes'));
app.use('/api/v1/warehouse/shipments', require('./modules/warehouse/routes/shipmentRoutes'));
app.use('/api/v1/warehouse/settings', require('./modules/warehouse/routes/settingsRoutes'));
app.use('/api/v1/customer/auth', require('./modules/customer/routes/authRoutes'));
app.use('/api/v1/customer/catalogue', require('./modules/customer/routes/catalogueRoutes'));
app.use('/api/v1/customer/requests', require('./modules/customer/routes/requestRoutes'));
app.use('/api/v1/office', require('./modules/office/routes/officeRoutes'));
const isLocalMongoUri = (() => {
  try {
    const uri = new URL(process.env.MONGODB_URI || '');
    return uri.protocol === 'mongodb:' &&
      ['localhost', '127.0.0.1', '::1', '[::1]'].includes(uri.hostname.toLowerCase()) &&
      !uri.username && !uri.password;
  } catch {
    return false;
  }
})();
if (process.env.NODE_ENV === 'development' && isLocalMongoUri) {
  app.use('/api/dev', require('./modules/shared/devRoutes'));
}

// Error handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
let server;
connectDB()
  .then(() => {
    app.locals.mongoDb = mongoose.connection.db;
    return Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  })
  .then(() => {
    server = app.listen(PORT, () => {
      console.log(`\n🚀 Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
      console.log(`📦 Garment ERP API: http://localhost:${PORT}/api/health\n`);
    });
  })
  .catch((error) => {
    console.error(`Backend startup failed: ${error.message}`);
    process.exitCode = 1;
  });

// Graceful shutdown
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err.message);
  if (server) server.close(() => process.exit(1));
  else process.exit(1);
});

process.on('SIGTERM', () => {
  console.info('SIGTERM received. Shutting down gracefully');
  if (server) server.close(() => process.exit(0));
  else process.exit(0);
});

module.exports = app;
