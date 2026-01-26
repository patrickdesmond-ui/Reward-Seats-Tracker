import { Router, Request, Response } from 'express';
import {
  getAllRoutes,
  getRouteById,
  createRoute,
  updateRoute,
  deleteRoute,
} from '../database/db';
import { RouteInput, ApiResponse, Route } from '../types';

const router = Router();

// GET /api/routes - Get all routes
router.get('/', (req: Request, res: Response) => {
  try {
    const routes = getAllRoutes();
    const response: ApiResponse<Route[]> = { success: true, data: routes };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/routes/:id - Get a specific route
router.get('/:id', (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    const route = getRouteById(id);

    if (!route) {
      const response: ApiResponse<null> = { success: false, error: 'Route not found' };
      res.status(404).json(response);
      return;
    }

    const response: ApiResponse<Route> = { success: true, data: route };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// POST /api/routes - Create a new route
router.post('/', (req: Request, res: Response) => {
  try {
    const input: RouteInput = req.body;

    // Validate required fields
    if (!input.name || !input.origin || !input.destination || !input.dateStart || !input.dateEnd) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'Missing required fields: name, origin, destination, dateStart, dateEnd',
      };
      res.status(400).json(response);
      return;
    }

    // Validate airport codes
    if (input.origin.length !== 3 || input.destination.length !== 3) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'Airport codes must be 3 characters',
      };
      res.status(400).json(response);
      return;
    }

    // Validate dates
    const startDate = new Date(input.dateStart);
    const endDate = new Date(input.dateEnd);
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'Invalid date format. Use YYYY-MM-DD',
      };
      res.status(400).json(response);
      return;
    }

    if (endDate < startDate) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'End date must be after start date',
      };
      res.status(400).json(response);
      return;
    }

    // Validate at least one cabin class is selected
    const hasCabinClass = input.cabinEconomy || input.cabinPremiumEconomy ||
                          input.cabinBusiness || input.cabinFirst;
    if (!hasCabinClass && input.cabinBusiness === false && input.cabinFirst === false) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'At least one cabin class must be selected',
      };
      res.status(400).json(response);
      return;
    }

    const route = createRoute(input);
    const response: ApiResponse<Route> = { success: true, data: route };
    res.status(201).json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// PUT /api/routes/:id - Update a route
router.put('/:id', (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    const input: Partial<RouteInput> = req.body;

    // Validate airport codes if provided
    if (input.origin && input.origin.length !== 3) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'Origin airport code must be 3 characters',
      };
      res.status(400).json(response);
      return;
    }

    if (input.destination && input.destination.length !== 3) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'Destination airport code must be 3 characters',
      };
      res.status(400).json(response);
      return;
    }

    const route = updateRoute(id, input);

    if (!route) {
      const response: ApiResponse<null> = { success: false, error: 'Route not found' };
      res.status(404).json(response);
      return;
    }

    const response: ApiResponse<Route> = { success: true, data: route };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// DELETE /api/routes/:id - Delete a route
router.delete('/:id', (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    const deleted = deleteRoute(id);

    if (!deleted) {
      const response: ApiResponse<null> = { success: false, error: 'Route not found' };
      res.status(404).json(response);
      return;
    }

    const response: ApiResponse<{ deleted: boolean }> = { success: true, data: { deleted: true } };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// POST /api/routes/:id/duplicate - Duplicate a route (for creating return legs)
router.post('/:id/duplicate', (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    const existing = getRouteById(id);

    if (!existing) {
      const response: ApiResponse<null> = { success: false, error: 'Route not found' };
      res.status(404).json(response);
      return;
    }

    // Create new route with swapped origin/destination
    const newRoute = createRoute({
      name: `${existing.name} (Return)`,
      origin: existing.destination,
      destination: existing.origin,
      dateStart: existing.dateStart,
      dateEnd: existing.dateEnd,
      cabinEconomy: existing.cabinEconomy,
      cabinPremiumEconomy: existing.cabinPremiumEconomy,
      cabinBusiness: existing.cabinBusiness,
      cabinFirst: existing.cabinFirst,
      directOnly: existing.directOnly,
      enabled: existing.enabled,
    });

    const response: ApiResponse<Route> = { success: true, data: newRoute };
    res.status(201).json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

export default router;
