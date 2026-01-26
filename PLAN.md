# Qantas Reward Seat Tracker - Implementation Plan

## Overview

A personal tool to automatically monitor Qantas Classic Reward seat availability for a Platinum frequent flyer member. The tool will:

1. Log into Qantas.com with your credentials
2. Search specified routes using the multi-city reward search
3. Store availability snapshots in a local database
4. Detect new availability and send notifications
5. Run on a configurable schedule (default: every 6-12 hours)

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Reward Seat Tracker                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐       │
│  │   Config     │    │   Scraper    │    │   Database   │       │
│  │              │───▶│  (Playwright)│───▶│   (SQLite)   │       │
│  │ - Routes     │    │              │    │              │       │
│  │ - Credentials│    │ - Login      │    │ - Snapshots  │       │
│  │ - Alerts     │    │ - Search     │    │ - History    │       │
│  └──────────────┘    │ - Parse      │    └──────┬───────┘       │
│                      └──────────────┘           │               │
│                                                  │               │
│                      ┌──────────────┐           │               │
│                      │    Differ    │◀──────────┘               │
│                      │              │                           │
│                      │ Compare new  │                           │
│                      │ vs previous  │                           │
│                      └──────┬───────┘                           │
│                             │                                    │
│                             ▼                                    │
│                      ┌──────────────┐                           │
│                      │   Notifier   │                           │
│                      │              │                           │
│                      │ - Email      │                           │
│                      │ - Pushover   │                           │
│                      │ - Telegram   │                           │
│                      └──────────────┘                           │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘

Scheduler (cron/systemd/node-cron)
         │
         ▼
    Runs every 6-12 hours
```

## Project Structure

```
reward-seats-tracker/
├── src/
│   ├── index.ts                 # Main entry point
│   ├── scraper/
│   │   ├── qantas-scraper.ts    # Playwright automation for Qantas
│   │   ├── login.ts             # Handle Qantas login flow
│   │   ├── search.ts            # Perform reward searches
│   │   └── parser.ts            # Parse search results
│   ├── database/
│   │   ├── db.ts                # SQLite connection/setup
│   │   ├── schema.ts            # Database schema
│   │   └── queries.ts           # Database operations
│   ├── diff/
│   │   └── detector.ts          # Detect new availability
│   ├── notifications/
│   │   ├── notifier.ts          # Notification orchestrator
│   │   ├── email.ts             # Email via SendGrid/Nodemailer
│   │   ├── pushover.ts          # Pushover push notifications
│   │   └── telegram.ts          # Telegram bot notifications
│   ├── config/
│   │   └── config.ts            # Configuration loader
│   └── types/
│       └── index.ts             # TypeScript type definitions
├── config/
│   ├── config.example.yaml      # Example configuration
│   └── routes.example.yaml      # Example route definitions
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
| Browser Automation | Playwright | Better stealth than Puppeteer, handles modern sites well |
| Database | SQLite | Simple, no external dependencies, portable |
| Email | Nodemailer + SendGrid | Reliable, free tier available |
| Push Notifications | Pushover | Simple, one-time $5, excellent reliability |
| Scheduling | node-cron or system cron | Simple, reliable |
| Configuration | YAML + dotenv | Readable config, secure credentials |

## Configuration Design

### Main Config (config/config.yaml)

```yaml
# Scraping settings
scraper:
  headless: true              # Run browser headless
  timeout: 60000              # Page timeout in ms
  humanDelay:
    min: 2000                 # Min delay between actions (ms)
    max: 5000                 # Max delay between actions (ms)
  screenshots: true           # Save screenshots on error

# Scheduling
schedule:
  enabled: true
  intervalHours: 8            # Run every N hours
  randomDelayMinutes: 30      # Add random delay to avoid patterns

# Notifications
notifications:
  email:
    enabled: true
    to: "your-email@example.com"
  pushover:
    enabled: false
    userKey: ""               # Set in .env
  telegram:
    enabled: false
    chatId: ""                # Set in .env

# Alert preferences
alerts:
  cabinClasses:               # Which classes to alert on
    - business
    - first
  directFlightsOnly: false    # Only alert on direct flights
  minSeats: 1                 # Minimum seats to trigger alert
```

### Routes Config (config/routes.yaml)

```yaml
routes:
  - name: "Sydney to San Francisco"
    origin: SYD
    destination: SFO
    dateRanges:
      - start: "2025-06-01"
        end: "2025-06-30"
      - start: "2025-09-01"
        end: "2025-09-30"
    cabinClasses:
      - business
      - first
    enabled: true

  - name: "Sydney to Los Angeles"
    origin: SYD
    destination: LAX
    dateRanges:
      - start: "2025-06-01"
        end: "2025-06-30"
    cabinClasses:
      - business
      - first
    enabled: true

  - name: "Sydney to New York JFK"
    origin: SYD
    destination: JFK
    dateRanges:
      - start: "2025-06-01"
        end: "2025-06-30"
    cabinClasses:
      - business
      - first
    enabled: true

  - name: "Sydney to Dallas"
    origin: SYD
    destination: DFW
    dateRanges:
      - start: "2025-06-01"
        end: "2025-06-30"
    cabinClasses:
      - business
    enabled: true
```

### Environment Variables (.env)

```bash
# Qantas Credentials (KEEP SECRET)
QANTAS_USERNAME=your_ff_number
QANTAS_PASSWORD=your_password

# SendGrid (optional)
SENDGRID_API_KEY=your_key

# Pushover (optional)
PUSHOVER_USER_KEY=your_user_key
PUSHOVER_APP_TOKEN=your_app_token

# Telegram (optional)
TELEGRAM_BOT_TOKEN=your_bot_token
TELEGRAM_CHAT_ID=your_chat_id
```

## Database Schema

```sql
-- Track individual flights with availability
CREATE TABLE availability (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    -- Search context
    search_id TEXT NOT NULL,           -- Groups results from same search run
    searched_at DATETIME NOT NULL,

    -- Route info
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,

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

    UNIQUE(search_id, flight_date, flight_numbers, cabin_class)
);

-- Track search runs
CREATE TABLE search_runs (
    id TEXT PRIMARY KEY,               -- UUID
    started_at DATETIME NOT NULL,
    completed_at DATETIME,
    status TEXT DEFAULT 'running',     -- running, completed, failed
    routes_searched INTEGER DEFAULT 0,
    error_message TEXT
);

-- Track sent notifications (prevent duplicates)
CREATE TABLE notifications_sent (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sent_at DATETIME NOT NULL,
    availability_hash TEXT NOT NULL,
    notification_type TEXT,            -- email, pushover, telegram
    route_name TEXT,
    flight_date DATE,

    UNIQUE(availability_hash, notification_type)
);

-- Indexes for common queries
CREATE INDEX idx_availability_date ON availability(flight_date);
CREATE INDEX idx_availability_route ON availability(origin, destination);
CREATE INDEX idx_availability_hash ON availability(availability_hash);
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

## Notification Format

### Email Example

```
Subject: 🎫 New Business Class: SYD → SFO on Jun 15

New reward seat availability detected!

Route: Sydney (SYD) → San Francisco (SFO)
Date: Sunday, June 15, 2025
Flight: QF73
Departure: 11:50 AM → Arrival: 8:30 AM (same day)
Duration: 13h 40m
Class: Business
Airline: Qantas

Points: 144,600 + $198.50 taxes

⚠️ Book quickly - reward seats can disappear fast!

Login to book: https://www.qantas.com/au/en/book-a-trip/flights.html

---
This is an automated alert from your Reward Seat Tracker.
```

### Push Notification Example

```
Title: ✈️ Business SYD→SFO Jun 15

Body: QF73 - Qantas direct flight available!
144,600 pts + $198 taxes
```

## Running the Tracker

### Manual Run

```bash
# Run once immediately
npm run search

# Run with specific routes
npm run search -- --routes "SYD-SFO,SYD-LAX"

# Dry run (no notifications)
npm run search -- --dry-run
```

### Scheduled Run

```bash
# Start the scheduler
npm run start

# Or use system cron (every 8 hours)
0 */8 * * * cd /path/to/tracker && npm run search >> logs/cron.log 2>&1
```

### Docker (Optional)

```dockerfile
FROM mcr.microsoft.com/playwright:v1.40.0-focal

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

CMD ["npm", "run", "start"]
```

## Security Considerations

1. **Credentials**: Stored in .env file, never committed to git
2. **Database**: Local SQLite, contains no sensitive data
3. **Sessions**: Not persisted between runs (fresh login each time)
4. **Logs**: Sanitized to not include credentials
5. **Screenshots**: Stored locally, may contain account info

## Limitations & Known Issues

1. **2FA**: If Qantas prompts for 2FA, manual intervention required
2. **Site changes**: Qantas UI updates may break selectors
3. **Rate limiting**: If Qantas blocks, need to wait or use proxy
4. **No mobile app**: Command line only (could add web UI later)
5. **Single user**: Designed for personal use only

## Future Enhancements (Not in Scope)

- Web dashboard to view availability trends
- Multiple user support
- Proxy rotation for increased reliability
- Browser extension to assist manual booking
- Integration with seats.aero for hybrid approach
- Price/points tracking over time
