import { Router, Request, Response } from 'express';
import { getSettings, updateSettings } from '../database/db';
import { sendTestEmail } from '../notifications/email';
import { QantasScraper } from '../scraper/qantas-scraper';
import { restartScheduler, isSchedulerRunning, getNextScheduledRun } from '../scheduler/scheduler';
import { ApiResponse, Settings, COMMON_AIRPORTS } from '../types';

const router = Router();

// GET /api/settings - Get current settings (passwords masked)
router.get('/', (req: Request, res: Response) => {
  try {
    const settings = getSettings();

    // Mask sensitive fields
    const maskedSettings = {
      ...settings,
      qantasPin: settings.qantasPin ? '********' : '',
      smtpPass: settings.smtpPass ? '********' : '',
      resendApiKey: settings.resendApiKey ? '********' : '',
    };

    const response: ApiResponse<typeof maskedSettings> = { success: true, data: maskedSettings };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// PUT /api/settings - Update settings
router.put('/', (req: Request, res: Response) => {
  try {
    const updates: Partial<Settings> = req.body;

    // Don't update password fields if they contain the mask
    if (updates.qantasPin === '********') {
      delete updates.qantasPin;
    }
    if (updates.smtpPass === '********') {
      delete updates.smtpPass;
    }
    if (updates.resendApiKey === '********') {
      delete updates.resendApiKey;
    }

    updateSettings(updates);

    // Restart scheduler if schedule settings changed
    if (updates.scheduleEnabled !== undefined || updates.scheduleIntervalHours !== undefined) {
      restartScheduler();
    }

    const settings = getSettings();
    const maskedSettings = {
      ...settings,
      qantasPin: settings.qantasPin ? '********' : '',
      smtpPass: settings.smtpPass ? '********' : '',
      resendApiKey: settings.resendApiKey ? '********' : '',
    };

    const response: ApiResponse<typeof maskedSettings> = { success: true, data: maskedSettings };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// POST /api/settings/test-email - Send a test email
router.post('/test-email', async (req: Request, res: Response) => {
  try {
    const settings = getSettings();
    const result = await sendTestEmail(settings);

    if (result.success) {
      const response: ApiResponse<{ message: string }> = {
        success: true,
        data: { message: 'Test email sent successfully' },
      };
      res.json(response);
    } else {
      const response: ApiResponse<null> = { success: false, error: result.error };
      res.status(400).json(response);
    }
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// POST /api/settings/test-login - Test Qantas login credentials
router.post('/test-login', async (req: Request, res: Response) => {
  try {
    const scraper = new QantasScraper();
    const result = await scraper.testLogin();

    if (result.success) {
      const response: ApiResponse<{ message: string }> = {
        success: true,
        data: { message: 'Login successful! Credentials are valid.' },
      };
      res.json(response);
    } else {
      const response: ApiResponse<null> = { success: false, error: result.error };
      res.status(400).json(response);
    }
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/settings/scheduler-status - Get scheduler status
router.get('/scheduler-status', (req: Request, res: Response) => {
  try {
    const settings = getSettings();
    const response: ApiResponse<{
      enabled: boolean;
      running: boolean;
      intervalHours: number;
      nextRun: string | null;
    }> = {
      success: true,
      data: {
        enabled: settings.scheduleEnabled,
        running: isSchedulerRunning(),
        intervalHours: settings.scheduleIntervalHours,
        nextRun: getNextScheduledRun()?.toISOString() || null,
      },
    };
    res.json(response);
  } catch (error: any) {
    const response: ApiResponse<null> = { success: false, error: error.message };
    res.status(500).json(response);
  }
});

// GET /api/settings/airports - Get list of common airports
router.get('/airports', (req: Request, res: Response) => {
  const response: ApiResponse<typeof COMMON_AIRPORTS> = {
    success: true,
    data: COMMON_AIRPORTS,
  };
  res.json(response);
});

export default router;
