# Qantas Reward Seat Tracker

A personal tool to automatically monitor Qantas Classic Reward seat availability. Designed for Platinum frequent flyer members who want to track status-based availability.

## Features

- **Web UI** for easy configuration at `http://localhost:3000`
- **Authenticated search** - logs into Qantas to see Platinum-only availability
- **Multiple route tracking** - monitor 2-4 routes simultaneously (outbound + return)
- **Automatic scanning** - runs every 6-12 hours (configurable)
- **Email alerts** - get notified when new seats appear
- **Diff detection** - only alerts on newly available flights

## Quick Start

```bash
# Install dependencies
npm install

# Install Playwright browser
npx playwright install chromium

# Start the server
npm start
```

Then open `http://localhost:3000` in your browser.

## First-Time Setup

1. Go to **Settings** tab
2. Enter your Qantas Frequent Flyer number and password
3. Click "Test Login" to verify credentials
4. Configure email settings (Gmail with app password works great)
5. Click "Send Test Email" to verify
6. Go to **Routes** tab
7. Click "+ Add Route" to configure your first search

## Configuration

### Routes

Each route query includes:
- **Name**: Friendly identifier (e.g., "June Trip to SF")
- **Origin/Destination**: Airport codes (e.g., SYD → SFO)
- **Date Range**: Start and end dates to search
- **Cabin Classes**: Economy, Premium Economy, Business, First
- **Direct Only**: Filter for non-stop flights
- **Enabled**: Toggle without deleting

### Email (Gmail)

For Gmail, create an [App Password](https://support.google.com/accounts/answer/185833):
1. Go to Google Account → Security → 2-Step Verification
2. Scroll down to "App passwords"
3. Generate a new app password
4. Use that password in SMTP settings

Settings:
- SMTP Host: `smtp.gmail.com`
- SMTP Port: `587`
- Username: Your Gmail address
- Password: Your app password

## Running in Background

```bash
# Using PM2 (recommended)
npm install -g pm2
pm2 start npm --name "reward-tracker" -- start
pm2 save

# Or using Docker
docker build -t reward-tracker .
docker run -d -p 3000:3000 -v ./data:/app/data reward-tracker
```

## Project Structure

```
├── src/
│   ├── server.ts           # Express server
│   ├── scraper/            # Playwright browser automation
│   ├── api/                # REST API endpoints
│   ├── database/           # SQLite operations
│   ├── scheduler/          # Cron job scheduling
│   ├── diff/               # Change detection
│   └── notifications/      # Email alerts
├── web/                    # Frontend UI
├── data/                   # SQLite database
└── screenshots/            # Error screenshots
```

## Limitations

- **2FA**: If Qantas prompts for 2FA, manual intervention may be needed
- **Site Changes**: Qantas website updates may require scraper adjustments
- **Local Only**: Web UI only accessible on localhost
- **Personal Use**: Designed for individual use only

## Disclaimer

This tool is for personal use only. It automates browser interactions with Qantas.com using your own credentials. Use responsibly and respect Qantas terms of service.
