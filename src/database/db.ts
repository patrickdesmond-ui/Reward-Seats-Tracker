import Database from 'better-sqlite3';
import path from 'path';
import { Route, RouteInput, FlightAvailability, SearchRun, Settings, CabinClass } from '../types';

const DB_PATH = path.join(__dirname, '../../data/tracker.db');

let db: Database.Database;

export function initDatabase(): Database.Database {
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  // Create tables
  db.exec(`
    -- Route queries configured by user
    CREATE TABLE IF NOT EXISTS routes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      date_start DATE NOT NULL,
      date_end DATE NOT NULL,
      cabin_economy BOOLEAN DEFAULT 0,
      cabin_premium_economy BOOLEAN DEFAULT 0,
      cabin_business BOOLEAN DEFAULT 1,
      cabin_first BOOLEAN DEFAULT 1,
      direct_only BOOLEAN DEFAULT 0,
      enabled BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Track individual flights with availability
    CREATE TABLE IF NOT EXISTS availability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_id INTEGER REFERENCES routes(id),
      search_id TEXT NOT NULL,
      searched_at DATETIME NOT NULL,
      flight_date DATE NOT NULL,
      departure_time TEXT,
      arrival_time TEXT,
      flight_numbers TEXT,
      operating_airlines TEXT,
      is_direct BOOLEAN,
      stops INTEGER DEFAULT 0,
      duration_minutes INTEGER,
      cabin_class TEXT NOT NULL,
      seats_available INTEGER,
      points_required INTEGER,
      taxes_fees REAL,
      availability_hash TEXT,
      is_new BOOLEAN DEFAULT 1,
      UNIQUE(search_id, flight_date, flight_numbers, cabin_class)
    );

    -- Track search runs
    CREATE TABLE IF NOT EXISTS search_runs (
      id TEXT PRIMARY KEY,
      started_at DATETIME NOT NULL,
      completed_at DATETIME,
      status TEXT DEFAULT 'running',
      routes_searched INTEGER DEFAULT 0,
      new_availability_count INTEGER DEFAULT 0,
      error_message TEXT
    );

    -- Track sent notifications
    CREATE TABLE IF NOT EXISTS notifications_sent (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sent_at DATETIME NOT NULL,
      availability_hash TEXT NOT NULL,
      route_name TEXT,
      flight_date DATE,
      UNIQUE(availability_hash)
    );

    -- App settings
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Create indexes
    CREATE INDEX IF NOT EXISTS idx_availability_date ON availability(flight_date);
    CREATE INDEX IF NOT EXISTS idx_availability_route ON availability(route_id);
    CREATE INDEX IF NOT EXISTS idx_availability_hash ON availability(availability_hash);
    CREATE INDEX IF NOT EXISTS idx_availability_new ON availability(is_new);
    CREATE INDEX IF NOT EXISTS idx_notifications_hash ON notifications_sent(availability_hash);
  `);

  // Insert default settings if not exists
  const defaultSettings = [
    ['qantas_ff_number', ''],
    ['qantas_last_name', ''],
    ['qantas_pin', ''],
    ['email_enabled', 'true'],
    ['email_to', ''],
    ['smtp_host', 'smtp.gmail.com'],
    ['smtp_port', '587'],
    ['smtp_user', ''],
    ['smtp_pass', ''],
    ['resend_api_key', ''],
    ['schedule_enabled', 'true'],
    ['schedule_interval_hours', '8'],
    ['headless_mode', 'true'],
    ['human_delay_min', '2000'],
    ['human_delay_max', '5000'],
  ];

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );

  for (const [key, value] of defaultSettings) {
    insertSetting.run(key, value);
  }

  return db;
}

export function getDatabase(): Database.Database {
  if (!db) {
    return initDatabase();
  }
  return db;
}

// ============ Routes ============

export function getAllRoutes(): Route[] {
  const db = getDatabase();
  const rows = db.prepare('SELECT * FROM routes ORDER BY created_at DESC').all() as any[];
  return rows.map(mapRowToRoute);
}

export function getEnabledRoutes(): Route[] {
  const db = getDatabase();
  const rows = db.prepare('SELECT * FROM routes WHERE enabled = 1 ORDER BY created_at DESC').all() as any[];
  return rows.map(mapRowToRoute);
}

export function getRouteById(id: number): Route | null {
  const db = getDatabase();
  const row = db.prepare('SELECT * FROM routes WHERE id = ?').get(id) as any;
  return row ? mapRowToRoute(row) : null;
}

export function createRoute(input: RouteInput): Route {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO routes (name, origin, destination, date_start, date_end,
      cabin_economy, cabin_premium_economy, cabin_business, cabin_first,
      direct_only, enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    input.name,
    input.origin.toUpperCase(),
    input.destination.toUpperCase(),
    input.dateStart,
    input.dateEnd,
    input.cabinEconomy ? 1 : 0,
    input.cabinPremiumEconomy ? 1 : 0,
    input.cabinBusiness !== false ? 1 : 0,  // Default true
    input.cabinFirst !== false ? 1 : 0,     // Default true
    input.directOnly ? 1 : 0,
    input.enabled !== false ? 1 : 0         // Default true
  );

  return getRouteById(result.lastInsertRowid as number)!;
}

export function updateRoute(id: number, input: Partial<RouteInput>): Route | null {
  const db = getDatabase();
  const existing = getRouteById(id);
  if (!existing) return null;

  const updates: string[] = [];
  const values: any[] = [];

  if (input.name !== undefined) { updates.push('name = ?'); values.push(input.name); }
  if (input.origin !== undefined) { updates.push('origin = ?'); values.push(input.origin.toUpperCase()); }
  if (input.destination !== undefined) { updates.push('destination = ?'); values.push(input.destination.toUpperCase()); }
  if (input.dateStart !== undefined) { updates.push('date_start = ?'); values.push(input.dateStart); }
  if (input.dateEnd !== undefined) { updates.push('date_end = ?'); values.push(input.dateEnd); }
  if (input.cabinEconomy !== undefined) { updates.push('cabin_economy = ?'); values.push(input.cabinEconomy ? 1 : 0); }
  if (input.cabinPremiumEconomy !== undefined) { updates.push('cabin_premium_economy = ?'); values.push(input.cabinPremiumEconomy ? 1 : 0); }
  if (input.cabinBusiness !== undefined) { updates.push('cabin_business = ?'); values.push(input.cabinBusiness ? 1 : 0); }
  if (input.cabinFirst !== undefined) { updates.push('cabin_first = ?'); values.push(input.cabinFirst ? 1 : 0); }
  if (input.directOnly !== undefined) { updates.push('direct_only = ?'); values.push(input.directOnly ? 1 : 0); }
  if (input.enabled !== undefined) { updates.push('enabled = ?'); values.push(input.enabled ? 1 : 0); }

  if (updates.length === 0) return existing;

  updates.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  db.prepare(`UPDATE routes SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  return getRouteById(id);
}

export function deleteRoute(id: number): boolean {
  const db = getDatabase();
  const result = db.prepare('DELETE FROM routes WHERE id = ?').run(id);
  return result.changes > 0;
}

function mapRowToRoute(row: any): Route {
  return {
    id: row.id,
    name: row.name,
    origin: row.origin,
    destination: row.destination,
    dateStart: row.date_start,
    dateEnd: row.date_end,
    cabinEconomy: Boolean(row.cabin_economy),
    cabinPremiumEconomy: Boolean(row.cabin_premium_economy),
    cabinBusiness: Boolean(row.cabin_business),
    cabinFirst: Boolean(row.cabin_first),
    directOnly: Boolean(row.direct_only),
    enabled: Boolean(row.enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ============ Availability ============

export function saveAvailability(flights: FlightAvailability[]): void {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO availability
    (route_id, search_id, searched_at, flight_date, departure_time, arrival_time,
     flight_numbers, operating_airlines, is_direct, stops, duration_minutes,
     cabin_class, seats_available, points_required, taxes_fees, availability_hash, is_new)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMany = db.transaction((flights: FlightAvailability[]) => {
    for (const f of flights) {
      stmt.run(
        f.routeId, f.searchId, f.searchedAt, f.flightDate, f.departureTime, f.arrivalTime,
        f.flightNumbers, f.operatingAirlines, f.isDirect ? 1 : 0, f.stops, f.durationMinutes,
        f.cabinClass, f.seatsAvailable, f.pointsRequired, f.taxesFees, f.availabilityHash, f.isNew ? 1 : 0
      );
    }
  });

  insertMany(flights);
}

export function getLatestAvailability(routeId: number): FlightAvailability[] {
  const db = getDatabase();
  const rows = db.prepare(`
    SELECT a.* FROM availability a
    INNER JOIN (
      SELECT MAX(searched_at) as max_searched FROM availability WHERE route_id = ?
    ) latest ON a.searched_at = latest.max_searched
    WHERE a.route_id = ?
    ORDER BY a.flight_date, a.departure_time
  `).all(routeId, routeId) as any[];

  return rows.map(mapRowToAvailability);
}

export function getPreviousAvailabilityHashes(routeId: number): Set<string> {
  const db = getDatabase();
  const rows = db.prepare(`
    SELECT DISTINCT availability_hash FROM availability
    WHERE route_id = ? AND availability_hash IS NOT NULL
  `).all(routeId) as any[];

  return new Set(rows.map(r => r.availability_hash));
}

export function getAllAvailability(limit: number = 500): FlightAvailability[] {
  const db = getDatabase();
  const rows = db.prepare(`
    SELECT * FROM availability
    ORDER BY searched_at DESC, flight_date ASC
    LIMIT ?
  `).all(limit) as any[];

  return rows.map(mapRowToAvailability);
}

export function getNewAvailability(): FlightAvailability[] {
  const db = getDatabase();
  const rows = db.prepare(`
    SELECT * FROM availability
    WHERE is_new = 1
    ORDER BY flight_date ASC
  `).all() as any[];

  return rows.map(mapRowToAvailability);
}

export function markAvailabilityAsSeen(ids: number[]): void {
  if (ids.length === 0) return;
  const db = getDatabase();
  const placeholders = ids.map(() => '?').join(',');
  db.prepare(`UPDATE availability SET is_new = 0 WHERE id IN (${placeholders})`).run(...ids);
}

function mapRowToAvailability(row: any): FlightAvailability {
  return {
    id: row.id,
    routeId: row.route_id,
    searchId: row.search_id,
    searchedAt: row.searched_at,
    flightDate: row.flight_date,
    departureTime: row.departure_time,
    arrivalTime: row.arrival_time,
    flightNumbers: row.flight_numbers,
    operatingAirlines: row.operating_airlines,
    isDirect: Boolean(row.is_direct),
    stops: row.stops,
    durationMinutes: row.duration_minutes,
    cabinClass: row.cabin_class as CabinClass,
    seatsAvailable: row.seats_available,
    pointsRequired: row.points_required,
    taxesFees: row.taxes_fees,
    availabilityHash: row.availability_hash,
    isNew: Boolean(row.is_new),
  };
}

// ============ Search Runs ============

export function createSearchRun(id: string): SearchRun {
  const db = getDatabase();
  db.prepare(`
    INSERT INTO search_runs (id, started_at, status)
    VALUES (?, CURRENT_TIMESTAMP, 'running')
  `).run(id);

  return getSearchRun(id)!;
}

export function updateSearchRun(id: string, updates: Partial<SearchRun>): void {
  const db = getDatabase();
  const sets: string[] = [];
  const values: any[] = [];

  if (updates.status !== undefined) { sets.push('status = ?'); values.push(updates.status); }
  if (updates.routesSearched !== undefined) { sets.push('routes_searched = ?'); values.push(updates.routesSearched); }
  if (updates.newAvailabilityCount !== undefined) { sets.push('new_availability_count = ?'); values.push(updates.newAvailabilityCount); }
  if (updates.errorMessage !== undefined) { sets.push('error_message = ?'); values.push(updates.errorMessage); }
  if (updates.completedAt !== undefined) { sets.push('completed_at = ?'); values.push(updates.completedAt); }

  if (sets.length > 0) {
    values.push(id);
    db.prepare(`UPDATE search_runs SET ${sets.join(', ')} WHERE id = ?`).run(...values);
  }
}

export function getSearchRun(id: string): SearchRun | null {
  const db = getDatabase();
  const row = db.prepare('SELECT * FROM search_runs WHERE id = ?').get(id) as any;
  return row ? mapRowToSearchRun(row) : null;
}

export function getLatestSearchRun(): SearchRun | null {
  const db = getDatabase();
  const row = db.prepare('SELECT * FROM search_runs ORDER BY started_at DESC LIMIT 1').get() as any;
  return row ? mapRowToSearchRun(row) : null;
}

export function getRecentSearchRuns(limit: number = 10): SearchRun[] {
  const db = getDatabase();
  const rows = db.prepare('SELECT * FROM search_runs ORDER BY started_at DESC LIMIT ?').all(limit) as any[];
  return rows.map(mapRowToSearchRun);
}

function mapRowToSearchRun(row: any): SearchRun {
  return {
    id: row.id,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    status: row.status,
    routesSearched: row.routes_searched,
    newAvailabilityCount: row.new_availability_count,
    errorMessage: row.error_message,
  };
}

// ============ Notifications ============

export function hasNotificationBeenSent(hash: string): boolean {
  const db = getDatabase();
  const row = db.prepare('SELECT 1 FROM notifications_sent WHERE availability_hash = ?').get(hash);
  return Boolean(row);
}

export function markNotificationSent(hash: string, routeName: string, flightDate: string): void {
  const db = getDatabase();
  db.prepare(`
    INSERT OR IGNORE INTO notifications_sent (sent_at, availability_hash, route_name, flight_date)
    VALUES (CURRENT_TIMESTAMP, ?, ?, ?)
  `).run(hash, routeName, flightDate);
}

// ============ Settings ============

export function getSettings(): Settings {
  const db = getDatabase();
  const rows = db.prepare('SELECT key, value FROM settings').all() as any[];
  const map = new Map(rows.map(r => [r.key, r.value]));

  return {
    qantasFFNumber: map.get('qantas_ff_number') || '',
    qantasLastName: map.get('qantas_last_name') || '',
    qantasPin: map.get('qantas_pin') || '',
    emailEnabled: map.get('email_enabled') !== 'false',
    emailTo: map.get('email_to') || '',
    smtpHost: map.get('smtp_host') || 'smtp.gmail.com',
    smtpPort: parseInt(map.get('smtp_port') || '587'),
    smtpUser: map.get('smtp_user') || '',
    smtpPass: map.get('smtp_pass') || '',
    resendApiKey: map.get('resend_api_key') || '',
    scheduleEnabled: map.get('schedule_enabled') !== 'false',
    scheduleIntervalHours: parseInt(map.get('schedule_interval_hours') || '8'),
    headlessMode: map.get('headless_mode') !== 'false',
    humanDelayMin: parseInt(map.get('human_delay_min') || '2000'),
    humanDelayMax: parseInt(map.get('human_delay_max') || '5000'),
  };
}

export function updateSettings(updates: Partial<Settings>): void {
  const db = getDatabase();
  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)');

  const keyMap: Record<string, string> = {
    qantasFFNumber: 'qantas_ff_number',
    qantasLastName: 'qantas_last_name',
    qantasPin: 'qantas_pin',
    emailEnabled: 'email_enabled',
    emailTo: 'email_to',
    smtpHost: 'smtp_host',
    smtpPort: 'smtp_port',
    smtpUser: 'smtp_user',
    smtpPass: 'smtp_pass',
    resendApiKey: 'resend_api_key',
    scheduleEnabled: 'schedule_enabled',
    scheduleIntervalHours: 'schedule_interval_hours',
    headlessMode: 'headless_mode',
    humanDelayMin: 'human_delay_min',
    humanDelayMax: 'human_delay_max',
  };

  for (const [key, value] of Object.entries(updates)) {
    const dbKey = keyMap[key];
    if (dbKey && value !== undefined) {
      stmt.run(dbKey, String(value));
    }
  }
}
