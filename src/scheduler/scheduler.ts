import cron from 'node-cron';
import { v4 as uuidv4 } from 'uuid';
import {
  getSettings,
  getEnabledRoutes,
  createSearchRun,
  updateSearchRun,
  saveAvailability,
} from '../database/db';
import { searchRouteAvailability } from '../scraper/qantas-scraper';
import { detectNewAvailability, filterFlightsByRoutePreferences } from '../diff/detector';
import { sendAvailabilityNotification } from '../notifications/email';
import { AvailabilityChange, Route, FlightAvailability } from '../types';

let scheduledTask: cron.ScheduledTask | null = null;
let isSearchRunning = false;
let currentSearchId: string | null = null;

interface SearchProgress {
  searchId: string;
  status: 'running' | 'completed' | 'failed';
  currentRoute: string | null;
  routesCompleted: number;
  routesTotal: number;
  newAvailabilityCount: number;
  startedAt: Date;
  messages: string[];
}

let currentProgress: SearchProgress | null = null;

/**
 * Get the current search progress.
 */
export function getSearchProgress(): SearchProgress | null {
  return currentProgress;
}

/**
 * Check if a search is currently running.
 */
export function isSearchInProgress(): boolean {
  return isSearchRunning;
}

/**
 * Run a search for all enabled routes.
 */
export async function runSearch(): Promise<{
  success: boolean;
  searchId: string;
  newAvailabilityCount: number;
  error?: string;
}> {
  if (isSearchRunning) {
    return {
      success: false,
      searchId: currentSearchId || '',
      newAvailabilityCount: 0,
      error: 'Search already in progress',
    };
  }

  const settings = getSettings();
  if (!settings.qantasFFNumber || !settings.qantasLastName || !settings.qantasPin) {
    return {
      success: false,
      searchId: '',
      newAvailabilityCount: 0,
      error: 'Qantas credentials not configured (need FF number, last name, and PIN)',
    };
  }

  const routes = getEnabledRoutes();
  if (routes.length === 0) {
    return {
      success: false,
      searchId: '',
      newAvailabilityCount: 0,
      error: 'No routes configured',
    };
  }

  const searchId = uuidv4();
  currentSearchId = searchId;
  isSearchRunning = true;

  currentProgress = {
    searchId,
    status: 'running',
    currentRoute: null,
    routesCompleted: 0,
    routesTotal: routes.length,
    newAvailabilityCount: 0,
    startedAt: new Date(),
    messages: ['Search started'],
  };

  createSearchRun(searchId);
  const allChanges: AvailabilityChange[] = [];

  try {
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      currentProgress.currentRoute = `${route.origin} → ${route.destination}`;
      currentProgress.messages.push(`Searching ${route.name}...`);

      console.log(`[${i + 1}/${routes.length}] Searching ${route.name} (${route.origin} → ${route.destination})`);

      const result = await searchRouteAvailability(route, searchId, (msg) => {
        currentProgress!.messages.push(msg);
        console.log(`  ${msg}`);
      });

      if (result.success && result.flights.length > 0) {
        // Filter flights by route preferences
        const filteredFlights = filterFlightsByRoutePreferences(route, result.flights);

        // Save to database
        saveAvailability(filteredFlights);

        // Detect new availability
        const changes = detectNewAvailability(route, filteredFlights);
        allChanges.push(...changes);

        currentProgress.messages.push(`Found ${filteredFlights.length} flights, ${changes.length} new`);
        console.log(`  Found ${filteredFlights.length} flights, ${changes.length} new`);
      } else if (!result.success) {
        currentProgress.messages.push(`Error: ${result.error}`);
        console.error(`  Error: ${result.error}`);
      } else {
        currentProgress.messages.push('No availability found');
        console.log('  No availability found');
      }

      currentProgress.routesCompleted = i + 1;

      // Add delay between routes
      if (i < routes.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 10000));
      }
    }

    currentProgress.newAvailabilityCount = allChanges.length;
    currentProgress.status = 'completed';
    currentProgress.currentRoute = null;
    currentProgress.messages.push(`Search completed. ${allChanges.length} new flights found.`);

    // Update search run in database
    updateSearchRun(searchId, {
      status: 'completed',
      completedAt: new Date().toISOString(),
      routesSearched: routes.length,
      newAvailabilityCount: allChanges.length,
    });

    // Send notifications for new availability
    if (allChanges.length > 0) {
      console.log(`Sending notifications for ${allChanges.length} new flights...`);
      const emailResult = await sendAvailabilityNotification(allChanges);
      if (!emailResult.success) {
        console.error('Failed to send notification:', emailResult.error);
      }
    }

    return {
      success: true,
      searchId,
      newAvailabilityCount: allChanges.length,
    };
  } catch (error: any) {
    console.error('Search error:', error);
    currentProgress!.status = 'failed';
    currentProgress!.messages.push(`Error: ${error.message}`);

    updateSearchRun(searchId, {
      status: 'failed',
      completedAt: new Date().toISOString(),
      errorMessage: error.message,
    });

    return {
      success: false,
      searchId,
      newAvailabilityCount: 0,
      error: error.message,
    };
  } finally {
    isSearchRunning = false;
    currentSearchId = null;
  }
}

/**
 * Start the scheduled search job.
 */
export function startScheduler(): void {
  const settings = getSettings();

  if (!settings.scheduleEnabled) {
    console.log('Scheduler is disabled in settings');
    return;
  }

  // Stop existing scheduler if running
  stopScheduler();

  const intervalHours = settings.scheduleIntervalHours || 8;

  // Create cron expression for every N hours
  // Adding random minutes (0-30) to avoid patterns
  const randomMinutes = Math.floor(Math.random() * 30);
  const cronExpression = `${randomMinutes} */${intervalHours} * * *`;

  console.log(`Starting scheduler: every ${intervalHours} hours (cron: ${cronExpression})`);

  scheduledTask = cron.schedule(cronExpression, async () => {
    console.log('Scheduled search triggered');
    await runSearch();
  });

  scheduledTask.start();
}

/**
 * Stop the scheduled search job.
 */
export function stopScheduler(): void {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
    console.log('Scheduler stopped');
  }
}

/**
 * Restart the scheduler (e.g., after settings change).
 */
export function restartScheduler(): void {
  console.log('Restarting scheduler...');
  stopScheduler();
  startScheduler();
}

/**
 * Check if the scheduler is running.
 */
export function isSchedulerRunning(): boolean {
  return scheduledTask !== null;
}

/**
 * Get the next scheduled run time.
 */
export function getNextScheduledRun(): Date | null {
  if (!scheduledTask) return null;

  const settings = getSettings();
  const intervalHours = settings.scheduleIntervalHours || 8;

  // Estimate next run
  const now = new Date();
  const nextRun = new Date(now);
  nextRun.setHours(nextRun.getHours() + intervalHours);
  nextRun.setMinutes(0);
  nextRun.setSeconds(0);

  return nextRun;
}
