# Qantas Reward Seat Tracker - Implementation Plan

## Overview

A personal tool to automatically monitor Qantas Classic Reward seat availability for a Platinum frequent flyer member. Features a simple web interface for easy configuration.

### What It Does

1. **Web UI** at `localhost:3000` to configure routes, view results, and manage settings
2. **Logs into Qantas.com** with your Platinum credentials (sees status-based availability)
3. **Searches your configured routes** (2-4 queries for outbound/return trips)
4. **Detects new availability** by comparing against previous scans
5. **Sends email alerts** when new seats appear
6. **Runs automatically** every 6-12 hours (configurable)

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Reward Seat Tracker                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                      Web UI (localhost:3000)              │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐       │   │
│  │  │ Route Setup │  │  Dashboard  │  │  Settings   │       │   │
│  │  │             │  │             │  │             │       │   │
│  │  │ - Add route │  │ - Results   │  │ - Email     │       │   │
│  │  │ - Origin    │  │ - History   │  │ - Schedule  │       │   │
│  │  │ - Dest      │  │ - Run now   │  │ - Qantas    │       │   │
│  │  │ - Dates     │  │             │  │   login     │       │   │
│  │  │ - Classes ☑ │  │             │  │             │       │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘       │   │
│  └──────────────────────────────────────────────────────────┘   │
│                              │                                   │
│                              ▼                                   │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐       │
│  │   Database   │◀───│   Backend    │───▶│   Scraper    │       │
│  │   (SQLite)   │    │   (Express)  │    │  (Playwright)│       │
│  │              │    │              │    │              │       │
│  │ - Routes     │    │ - REST API   │    │ - Login      │       │
│  │ - Results    │    │ - Scheduler  │    │ - Search     │       │
│  │ - History    │    │ - Differ     │    │ - Parse      │       │
│  └──────────────┘    └──────┬───────┘    └──────────────┘       │
│                             │                                    │
│                             ▼                                    │
│                      ┌──────────────┐                           │
│                      │   Notifier   │                           │
│                      │   (Email)    │                           │
│                      └──────────────┘                           │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘

Scheduler runs every 6-12 hours (configurable via UI)
```

## Project Structure

```
reward-seats-tracker/
├── src/
│   ├── server.ts                # Express server entry point
│   ├── scraper/
│   │   ├── qantas-scraper.ts    # Playwright automation for Qantas
│   │   ├── login.ts             # Handle Qantas login flow
│   │   ├── search.ts            # Perform reward searches
│   │   └── parser.ts            # Parse search results
│   ├── api/
│   │   ├── routes.ts            # REST API for route management
│   │   ├── results.ts           # REST API for search results
│   │   └── settings.ts          # REST API for settings
│   ├── database/
│   │   ├── db.ts                # SQLite connection/setup
│   │   ├── schema.ts            # Database schema
│   │   └── queries.ts           # Database operations
│   ├── scheduler/
│   │   └── scheduler.ts         # Background job scheduler
│   ├── diff/
│   │   └── detector.ts          # Detect new availability
│   ├── notifications/
│   │   └── email.ts             # Email notifications
│   └── types/
│       └── index.ts             # TypeScript type definitions
├── web/                         # Frontend UI
│   ├── index.html               # Main HTML page
│   ├── css/
│   │   └── styles.css           # Styling
│   └── js/
│       ├── app.js               # Main application logic
│       ├── routes.js            # Route management UI
│       ├── results.js           # Results display
│       └── settings.js          # Settings UI
├── data/                        # SQLite database location
├── logs/                        # Log files
├── package.json
├── tsconfig.json
├── .env.example
├── .gitignore
└── README.md
```

## Technology Stack

| Component | Technology | Rationale |
|-----------|------------|-----------|
| Language | TypeScript | Type safety, good Playwright support |
| Backend | Express.js | Simple, well-documented REST API framework |
| Frontend | Vanilla HTML/CSS/JS | No build step needed, simple and fast |
| Browser Automation | Playwright | Better stealth than Puppeteer, handles modern sites well |
| Database | SQLite | Simple, no external dependencies, portable |
| Email | Nodemailer | Reliable, works with any SMTP (Gmail, SendGrid, etc.) |
| Scheduling | node-cron | Built-in, no external dependencies |

## Web Interface

The web UI runs locally at `http://localhost:3000` and provides an easy way to manage everything.

### Pages

#### 1. Dashboard (Home)
- Overview of active route queries
- Last scan time and next scheduled scan
- Recent availability alerts
- Quick "Run Now" button to trigger immediate scan
- Scan status indicator (running/idle)

#### 2. Routes Page
- List of all configured route queries (2-4 at a time)
- Add new route form:
  - **Name**: Friendly name (e.g., "June Trip to SF")
  - **Origin**: Airport dropdown/autocomplete (SYD, MEL, BNE, etc.)
  - **Destination**: Airport dropdown/autocomplete (SFO, LAX, JFK, DFW, LHR, etc.)
  - **Date Range**: Start and end date pickers
  - **Cabin Classes**: Checkboxes for:
    - [ ] Economy
    - [ ] Premium Economy
    - [x] Business
    - [x] First
  - **Direct flights only**: Checkbox
  - **Enabled**: Toggle on/off
- Edit/Delete existing routes
- Duplicate route (for return legs)

#### 3. Results Page
- Table of all found availability
- Filters: by route, date range, cabin class, airline
- Columns: Date, Flight, Route, Airline, Class, Stops, Duration, Points, Status (New/Seen)
- Sort by date, points, duration
- Mark as "interested" or "dismiss"

#### 4. Settings Page
- **Qantas Login**:
  - Frequent Flyer number input
  - Password input (stored securely)
  - "Test Login" button
- **Email Notifications**:
  - Enable/disable toggle
  - Email address to send alerts to
  - SMTP settings (or use Gmail/SendGrid)
  - "Send Test Email" button
- **Schedule**:
  - Interval slider (6-12 hours)
  - Enable/disable automatic scanning
- **Advanced**:
  - Human delay settings
  - Screenshot on error toggle

### UI Wireframe - Routes Page

```
┌─────────────────────────────────────────────────────────────────┐
│  Reward Seat Tracker          [Dashboard] [Routes] [Settings]   │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  Your Route Queries                              [+ Add Route]   │
│  ─────────────────────────────────────────────────────────────  │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │ ✓ June Trip to SF                              [Edit ❙ X]│    │
│  │   SYD → SFO  ·  Jun 1 - Jun 30, 2025                    │    │
│  │   Business, First  ·  Any connections                    │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │ ✓ Return from LA                               [Edit ❙ X]│    │
│  │   LAX → SYD  ·  Jun 20 - Jul 10, 2025                   │    │
│  │   Business, First  ·  Direct only                        │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │ ○ September Europe (disabled)                  [Edit ❙ X]│    │
│  │   SYD → LHR  ·  Sep 1 - Sep 30, 2025                    │    │
│  │   Business  ·  Any connections                           │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### UI Wireframe - Add/Edit Route Modal

```
┌─────────────────────────────────────────────────────────────────┐
│  Add New Route Query                                       [X]   │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  Name:  [June Trip to SF________________________]               │
│                                                                  │
│  From:  [SYD - Sydney ▼]        To:  [SFO - San Francisco ▼]   │
│                                                                  │
│  Date Range:                                                     │
│  Start: [📅 Jun 1, 2025]        End: [📅 Jun 30, 2025]         │
│                                                                  │
│  Cabin Classes:                                                  │
│  [ ] Economy          [ ] Premium Economy                        │
│  [x] Business         [x] First                                  │
│                                                                  │
│  [ ] Direct flights only                                         │
│                                                                  │
│  [x] Enabled                                                     │
│                                                                  │
│                                    [Cancel]  [Save Route]        │
└─────────────────────────────────────────────────────────────────┘
```

## Configuration

All configuration is managed through the web UI and stored in the SQLite database. No manual config files needed!

### Environment Variables (.env) - Optional Overrides

```bash
# Optional: Override default port
PORT=3000

# Optional: For production email (otherwise configure via UI)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
```

### Default Settings (configurable via UI)

| Setting | Default | Description |
|---------|---------|-------------|
| Scan interval | 8 hours | How often to check for availability |
| Human delay | 2-5 seconds | Random delay between actions |
| Headless mode | On | Run browser invisibly |
| Screenshots on error | On | Capture screen when errors occur |

## Database Schema

```sql
-- Route queries configured by user (2-4 at a time)
CREATE TABLE routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,                -- Friendly name: "June Trip to SF"
    origin TEXT NOT NULL,              -- Airport code: "SYD"
    destination TEXT NOT NULL,         -- Airport code: "SFO"
    date_start DATE NOT NULL,          -- Start of date range
    date_end DATE NOT NULL,            -- End of date range
    cabin_economy BOOLEAN DEFAULT 0,
    cabin_premium_economy BOOLEAN DEFAULT 0,
    cabin_business BOOLEAN DEFAULT 1,
    cabin_first BOOLEAN DEFAULT 1,
    direct_only BOOLEAN DEFAULT 0,     -- Only show direct flights
    enabled BOOLEAN DEFAULT 1,         -- Can disable without deleting
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Track individual flights with availability
CREATE TABLE availability (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id INTEGER REFERENCES routes(id),
    search_id TEXT NOT NULL,           -- Groups results from same search run
    searched_at DATETIME NOT NULL,

    -- Flight details
    flight_date DATE NOT NULL,
    departure_time TEXT,
    arrival_time TEXT,
    flight_numbers TEXT,               -- e.g., "QF11" or "QF93,AA100"
    operating_airlines TEXT,           -- e.g., "Qantas" or "Qantas,American"
    is_direct BOOLEAN,
    stops INTEGER DEFAULT 0,
    duration_minutes INTEGER,

    -- Availability
    cabin_class TEXT NOT NULL,         -- economy, premium_economy, business, first
    seats_available INTEGER,           -- Number of seats if shown
    points_required INTEGER,           -- Points cost if shown
    taxes_fees REAL,                   -- Taxes/fees if shown

    -- For deduplication
    availability_hash TEXT,            -- Hash of flight details for comparison
    is_new BOOLEAN DEFAULT 1,          -- Flag for new availability

    UNIQUE(search_id, flight_date, flight_numbers, cabin_class)
);

-- Track search runs
CREATE TABLE search_runs (
    id TEXT PRIMARY KEY,               -- UUID
    started_at DATETIME NOT NULL,
    completed_at DATETIME,
    status TEXT DEFAULT 'running',     -- running, completed, failed
    routes_searched INTEGER DEFAULT 0,
    new_availability_count INTEGER DEFAULT 0,
    error_message TEXT
);

-- Track sent notifications (prevent duplicates)
CREATE TABLE notifications_sent (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sent_at DATETIME NOT NULL,
    availability_hash TEXT NOT NULL,
    route_name TEXT,
    flight_date DATE,

    UNIQUE(availability_hash)
);

-- App settings (key-value store)
CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Default settings
INSERT INTO settings (key, value) VALUES
    ('qantas_username', ''),
    ('qantas_password_encrypted', ''),
    ('email_enabled', 'true'),
    ('email_to', ''),
    ('smtp_host', 'smtp.gmail.com'),
    ('smtp_port', '587'),
    ('smtp_user', ''),
    ('smtp_pass_encrypted', ''),
    ('schedule_enabled', 'true'),
    ('schedule_interval_hours', '8'),
    ('headless_mode', 'true'),
    ('human_delay_min', '2000'),
    ('human_delay_max', '5000');

-- Indexes for common queries
CREATE INDEX idx_availability_date ON availability(flight_date);
CREATE INDEX idx_availability_route ON availability(route_id);
CREATE INDEX idx_availability_hash ON availability(availability_hash);
CREATE INDEX idx_availability_new ON availability(is_new);
CREATE INDEX idx_notifications_hash ON notifications_sent(availability_hash);
```

## Scraper Design

### Login Flow

1. Navigate to qantas.com/au/en.html
2. Click "Log in" button
3. Wait for login modal/page
4. Enter FF number and password
5. Handle potential 2FA (manual intervention may be needed first time)
6. Verify logged in state (check for member name/status)
7. Store session cookies for reuse within same run

### Search Flow

1. Navigate to reward booking page
2. Select "Use points - Classic Reward"
3. Enter origin and destination
4. Select date (will show ±14 day window)
5. Select cabin class filter
6. Wait for results to load
7. Parse all available flights
8. Handle pagination if present
9. Repeat for each route/date combination

### Anti-Detection Measures

```typescript
// Stealth configuration
const browser = await playwright.chromium.launch({
  headless: true,
  args: [
    '--disable-blink-features=AutomationControlled',
    '--disable-dev-shm-usage',
    '--no-sandbox',
  ],
});

// Human-like behavior
async function humanDelay(min = 2000, max = 5000) {
  const delay = Math.random() * (max - min) + min;
  await page.waitForTimeout(delay);
}

// Randomized mouse movements
async function humanClick(selector: string) {
  const element = await page.locator(selector);
  await element.hover();
  await humanDelay(100, 300);
  await element.click();
}

// Realistic typing
async function humanType(selector: string, text: string) {
  const element = await page.locator(selector);
  for (const char of text) {
    await element.type(char, { delay: Math.random() * 100 + 50 });
  }
}
```

### Error Handling

- **CAPTCHA detected**: Log error, send notification to user, pause for manual intervention
- **Session expired**: Re-login automatically
- **Element not found**: Screenshot, retry with backoff, then fail gracefully
- **Rate limited**: Exponential backoff, extend delay between searches
- **Network error**: Retry up to 3 times with backoff

## Diff Detection Logic

```typescript
interface AvailabilityChange {
  type: 'new' | 'removed' | 'changed';
  flight: FlightAvailability;
  previousState?: FlightAvailability;
}

function detectChanges(
  current: FlightAvailability[],
  previous: FlightAvailability[]
): AvailabilityChange[] {
  const changes: AvailabilityChange[] = [];

  const prevMap = new Map(previous.map(f => [f.hash, f]));
  const currMap = new Map(current.map(f => [f.hash, f]));

  // Find new availability
  for (const [hash, flight] of currMap) {
    if (!prevMap.has(hash)) {
      changes.push({ type: 'new', flight });
    }
  }

  // Find removed availability (optional, for logging)
  for (const [hash, flight] of prevMap) {
    if (!currMap.has(hash)) {
      changes.push({ type: 'removed', flight });
    }
  }

  return changes;
}
```

## Email Notification Format

```
Subject: New Reward Seats Found: SYD → SFO

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  NEW BUSINESS CLASS AVAILABILITY

  Route:     Sydney (SYD) → San Francisco (SFO)
  Query:     "June Trip to SF"

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  ✈ Sun, June 15, 2025
    QF73 - Qantas
    Departs 11:50 AM → Arrives 8:30 AM (same day)
    Duration: 13h 40m · Direct flight
    Business Class
    144,600 points + $198.50 taxes

  ✈ Mon, June 16, 2025
    AA73 / QF8420 - American Airlines
    Departs 9:00 PM → Arrives 6:45 PM (+1 day)
    Duration: 18h 45m · 1 stop (LAX)
    Business Class
    144,600 points + $245.00 taxes

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  Book now: https://www.qantas.com/au/en/book-a-trip/flights.html

  ⚠️  Reward seats can disappear quickly!

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
This alert was sent by your Reward Seat Tracker.
View all results: http://localhost:3000/results
```

## Running the Tracker

### Quick Start

```bash
# Install dependencies
npm install

# Install Playwright browsers
npx playwright install chromium

# Start the server (includes web UI and scheduler)
npm start
```

Then open `http://localhost:3000` in your browser.

### First-Time Setup (via Web UI)

1. Go to **Settings** tab
2. Enter your Qantas Frequent Flyer number and password
3. Click "Test Login" to verify credentials work
4. Configure your email settings (Gmail works great with app passwords)
5. Click "Send Test Email" to verify
6. Go to **Routes** tab
7. Click "+ Add Route" and configure your first search
8. The scheduler will automatically run based on your interval setting

### Manual Scan

From the Dashboard, click the **"Run Now"** button to trigger an immediate scan of all enabled routes.

### Running in Background (Production)

```bash
# Using PM2 (recommended)
npm install -g pm2
pm2 start npm --name "reward-tracker" -- start
pm2 save

# Or using systemd (Linux)
# See systemd service file in docs/

# Or using Docker
docker build -t reward-tracker .
docker run -d -p 3000:3000 -v ./data:/app/data reward-tracker
```

### Docker (Optional)

```dockerfile
FROM mcr.microsoft.com/playwright:v1.40.0-focal

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]
```

## Security Considerations

1. **Credentials**: Stored in .env file, never committed to git
2. **Database**: Local SQLite, contains no sensitive data
3. **Sessions**: Not persisted between runs (fresh login each time)
4. **Logs**: Sanitized to not include credentials
5. **Screenshots**: Stored locally, may contain account info

## Limitations & Known Issues

1. **2FA**: If Qantas prompts for 2FA, manual intervention required the first time
2. **Site changes**: Qantas UI updates may break selectors (will need maintenance)
3. **Rate limiting**: If Qantas blocks requests, you may need to wait or reduce frequency
4. **Local only**: Web UI only accessible on your local machine (localhost)
5. **Single user**: Designed for personal use only

## Future Enhancements (Not in Initial Scope)

- Availability trend charts over time
- Points price tracking/alerts
- Mobile-responsive UI improvements
- Proxy rotation for increased reliability
- Integration with seats.aero for hybrid monitoring
- Browser extension to speed up booking
