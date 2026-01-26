import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';

// Load environment variables
dotenv.config();

import { initDatabase } from './database/db';
import { startScheduler, runSearch, getSearchProgress, isSearchInProgress } from './scheduler/scheduler';
import routesApi from './api/routes';
import resultsApi from './api/results';
import settingsApi from './api/settings';
import { authMiddleware, validatePassword, invalidateSession, isAuthEnabled } from './middleware/auth';
import { ApiResponse } from './types';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(cookieParser());

// Health check endpoint (no auth required)
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth endpoints (no auth required)
app.post('/api/auth/login', (req: Request, res: Response) => {
  const { password } = req.body;

  if (!isAuthEnabled()) {
    // No password configured, just redirect
    const response: ApiResponse<{ message: string }> = {
      success: true,
      data: { message: 'No authentication required' },
    };
    res.json(response);
    return;
  }

  if (!password) {
    const response: ApiResponse<null> = {
      success: false,
      error: 'Password is required',
    };
    res.status(400).json(response);
    return;
  }

  const token = validatePassword(password);

  if (token) {
    // Set session cookie
    res.cookie('session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    const response: ApiResponse<{ message: string }> = {
      success: true,
      data: { message: 'Login successful' },
    };
    res.json(response);
  } else {
    const response: ApiResponse<null> = {
      success: false,
      error: 'Invalid password',
    };
    res.status(401).json(response);
  }
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = req.cookies?.session;
  if (token) {
    invalidateSession(token);
  }
  res.clearCookie('session');
  const response: ApiResponse<{ message: string }> = {
    success: true,
    data: { message: 'Logged out' },
  };
  res.json(response);
});

app.get('/api/auth/status', (req: Request, res: Response) => {
  const response: ApiResponse<{ authRequired: boolean }> = {
    success: true,
    data: { authRequired: isAuthEnabled() },
  };
  res.json(response);
});

// Login page (no auth required)
app.get('/login', (req: Request, res: Response) => {
  if (!isAuthEnabled()) {
    res.redirect('/');
    return;
  }
  res.sendFile(path.join(__dirname, '../web/login.html'));
});

// Apply auth middleware for all subsequent routes
app.use(authMiddleware);

// Serve static files from web directory
app.use(express.static(path.join(__dirname, '../web')));

// API Routes
app.use('/api/routes', routesApi);
app.use('/api/results', resultsApi);
app.use('/api/settings', settingsApi);

// POST /api/search/run - Trigger a manual search
app.post('/api/search/run', async (req: Request, res: Response) => {
  try {
    if (isSearchInProgress()) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'Search already in progress',
      };
      res.status(409).json(response);
      return;
    }

    // Start search in background
    runSearch().then(result => {
      console.log('Search completed:', result);
    }).catch(err => {
      console.error('Search error:', err);
    });

    const response: ApiResponse<{ message: string }> = {
      success: true,
      data: { message: 'Search started' },
    };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/search/status - Get current search status
app.get('/api/search/status', (req: Request, res: Response) => {
  try {
    const progress = getSearchProgress();
    const response: ApiResponse<typeof progress> = {
      success: true,
      data: progress,
    };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// Serve index.html for all other routes (SPA support)
app.get('*', (req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, '../web/index.html'));
});

// Initialize and start server
async function start() {
  try {
    // Initialize database
    console.log('Initializing database...');
    initDatabase();

    // Start the scheduler
    console.log('Starting scheduler...');
    startScheduler();

    // Log auth status
    if (isAuthEnabled()) {
      console.log('Password protection: ENABLED');
    } else {
      console.log('Password protection: DISABLED (set APP_PASSWORD env var to enable)');
    }

    // Start the server
    app.listen(PORT, () => {
      console.log(`
╔═══════════════════════════════════════════════════════════════╗
║                                                               ║
║   Reward Seat Tracker is running!                             ║
║                                                               ║
║   Open http://localhost:${PORT} in your browser                 ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝
      `);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();
