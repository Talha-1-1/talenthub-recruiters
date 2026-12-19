const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { rateLimit } = require('express-rate-limit');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const chatRoutes = require('./routes/chatRoutes');
const { protect } = require('./middleware/authMiddleware');
const { getUserProfile } = require('./controllers/authController');
const initSocket = require('./socket/socketHandler');

// Load environment variables
dotenv.config();

const app = express();
const server = http.createServer(app);

// Configure Socket.io with CORS support for React frontend (skipped in serverless Vercel)
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || '*',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

// Initialize JWT-authenticated Socket.io handlers
initSocket(io);

// Trust Vercel / reverse proxy headers for accurate rate-limiting
app.set('trust proxy', 1);

// Core Middleware
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Production rate-limiting middleware
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes.',
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts, please try again later.',
  },
});

app.use('/api', apiLimiter);
app.use('/api/auth', authLimiter);

// Health check endpoint (does not require DB)
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    timestamp: new Date().toISOString(),
    service: 'TalentHub Recruiters Support Chat API',
  });
});

// Ensure MongoDB connection is ready before handling database-backed API routes
app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    return next();
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Database connection failed. Check MONGO_URI in environment variables.',
    });
  }
});

// Authentication routes (/api/auth/register, /api/auth/login, /api/auth/profile)
app.use('/api/auth', authRoutes);

// Direct protected profile route matching mentor specification (/api/profile)
app.get('/api/profile', protect, getUserProfile);

// Protected Chat & Message routes (/api/chats, /api/chats/:roomId)
app.use('/api/chats', chatRoutes);

// Serve built React frontend if client/dist exists (useful for unified hosting)
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    if (req.method === 'GET') {
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    }
    return next();
  });
}

// 404 Route Handler
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl} - Route not found`,
  });
});

// Global Error Handler (logs to console without exposing stack traces to clients)
app.use((err, req, res, next) => {
  console.error('[Global Error Handler]:', err.stack || err.message);
  const statusCode = err.status || err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 ? 'Internal Server Error' : err.message,
  });
});

const PORT = process.env.PORT || 5000;

if (!process.env.VERCEL) {
  connectDB().catch(() => {
    console.warn('[MongoDB] Warning: Initial connection failed. Ensure MongoDB is running or configure MONGO_URI.');
  });

  server.listen(PORT, () => {
    console.log(`=================================================`);
    console.log(`🚀 TalentHub Recruiters Server started!`);
    console.log(`📡 Port: ${PORT} | Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`🔒 Endpoints:`);
    console.log(`   - POST http://localhost:${PORT}/api/auth/register`);
    console.log(`   - POST http://localhost:${PORT}/api/auth/login`);
    console.log(`   - GET  http://localhost:${PORT}/api/profile (Protected)`);
    console.log(`   - GET  http://localhost:${PORT}/api/chats (Protected)`);
    console.log(`   - GET  http://localhost:${PORT}/api/chats/:roomId (Protected)`);
    console.log(`⚡ Socket.io listening with JWT authentication`);
    console.log(`=================================================`);
  });
}

app.app = app;
app.server = server;
app.io = io;

module.exports = app;
