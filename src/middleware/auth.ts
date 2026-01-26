import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

// Simple session store (in-memory)
const sessions = new Map<string, { expires: number }>();

// Session duration: 7 days
const SESSION_DURATION = 7 * 24 * 60 * 60 * 1000;

/**
 * Generate a secure session token
 */
function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash password for comparison
 */
function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

/**
 * Check if the app password is configured
 */
export function isAuthEnabled(): boolean {
  return Boolean(process.env.APP_PASSWORD);
}

/**
 * Validate password and create session
 */
export function validatePassword(password: string): string | null {
  const appPassword = process.env.APP_PASSWORD;

  if (!appPassword) {
    return null; // Auth not enabled
  }

  if (password === appPassword) {
    const token = generateSessionToken();
    sessions.set(token, { expires: Date.now() + SESSION_DURATION });
    return token;
  }

  return null;
}

/**
 * Validate session token
 */
export function validateSession(token: string): boolean {
  const session = sessions.get(token);

  if (!session) {
    return false;
  }

  if (Date.now() > session.expires) {
    sessions.delete(token);
    return false;
  }

  return true;
}

/**
 * Logout - invalidate session
 */
export function invalidateSession(token: string): void {
  sessions.delete(token);
}

/**
 * Auth middleware - protects routes
 */
export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Skip auth if no password is configured
  if (!isAuthEnabled()) {
    next();
    return;
  }

  // Allow login page and login API
  if (req.path === '/login' || req.path === '/login.html' || req.path === '/api/auth/login' || req.path === '/api/health') {
    next();
    return;
  }

  // Allow static assets for login page
  if (req.path.startsWith('/css/') || req.path.startsWith('/js/')) {
    next();
    return;
  }

  // Check for session cookie
  const cookies = parseCookies(req.headers.cookie || '');
  const sessionToken = cookies['session'];

  if (sessionToken && validateSession(sessionToken)) {
    next();
    return;
  }

  // Not authenticated
  if (req.path.startsWith('/api/')) {
    res.status(401).json({ success: false, error: 'Unauthorized' });
  } else {
    res.redirect('/login');
  }
}

/**
 * Parse cookies from header
 */
function parseCookies(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {};

  cookieHeader.split(';').forEach(cookie => {
    const [name, ...rest] = cookie.trim().split('=');
    if (name && rest.length > 0) {
      cookies[name] = rest.join('=');
    }
  });

  return cookies;
}

// Clean up expired sessions periodically
setInterval(() => {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (now > session.expires) {
      sessions.delete(token);
    }
  }
}, 60 * 60 * 1000); // Every hour
