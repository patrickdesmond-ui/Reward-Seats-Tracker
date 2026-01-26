import { Router, Request, Response } from 'express';
import {
  getAllAvailability,
  getNewAvailability,
  getLatestAvailability,
  markAvailabilityAsSeen,
  getRecentSearchRuns,
  getLatestSearchRun,
  getRouteById,
} from '../database/db';
import { ApiResponse, FlightAvailability, SearchRun } from '../types';

const router = Router();

// GET /api/results - Get all availability results
router.get('/', (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 500;
    const results = getAllAvailability(limit);

    const response: ApiResponse<FlightAvailability[]> = { success: true, data: results };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/results/new - Get only new (unseen) availability
router.get('/new', (req: Request, res: Response) => {
  try {
    const results = getNewAvailability();
    const response: ApiResponse<FlightAvailability[]> = { success: true, data: results };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/results/route/:routeId - Get latest availability for a specific route
router.get('/route/:routeId', (req: Request, res: Response) => {
  try {
    const routeId = parseInt(req.params.routeId);
    const route = getRouteById(routeId);

    if (!route) {
      const response: ApiResponse<null> = { success: false, error: 'Route not found' };
      res.status(404).json(response);
      return;
    }

    const results = getLatestAvailability(routeId);
    const response: ApiResponse<{ route: typeof route; availability: FlightAvailability[] }> = {
      success: true,
      data: { route, availability: results },
    };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// POST /api/results/mark-seen - Mark availability as seen
router.post('/mark-seen', (req: Request, res: Response) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids)) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'ids must be an array of availability IDs',
      };
      res.status(400).json(response);
      return;
    }

    markAvailabilityAsSeen(ids);
    const response: ApiResponse<{ marked: number }> = {
      success: true,
      data: { marked: ids.length },
    };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/results/search-runs - Get recent search runs
router.get('/search-runs', (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 10;
    const runs = getRecentSearchRuns(limit);
    const response: ApiResponse<SearchRun[]> = { success: true, data: runs };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/results/latest-run - Get the most recent search run
router.get('/latest-run', (req: Request, res: Response) => {
  try {
    const run = getLatestSearchRun();
    const response: ApiResponse<SearchRun | null> = { success: true, data: run };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

export default router;
