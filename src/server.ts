import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

import { initDatabase } from './database/db';
import { startScheduler, runSearch, getSearchProgress, isSearchInProgress } from './scheduler/scheduler';
import routesApi from './api/routes';
import resultsApi from './api/results';
import settingsApi from './api/settings';
import { ApiResponse } from './types';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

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
