# Qantas Reward Seat Tracker - Rewrite Plan

## Context & Current State

The repo already has a fully built app (Express + Playwright + SQLite + vanilla JS frontend). However, the scraper (`src/scraper/qantas-scraper.ts`) uses **guessed selectors** for the Qantas standard flight search page — these almost certainly don't work against the real site.

The user wants to pivot to the **multi-city calendar approach**, which is the proven method for finding reward seat availability over a date range.

## How the Qantas Multi-City Calendar Works

Based on research ([Point Hacks guide](https://www.pointhacks.com.au/qantas/reward-seat-calendar-view/), [Thrifty Traveler guide](https://thriftytraveler.com/guides/points/search-qantas-award-calendar/)):

1. Navigate to `https://www.qantas.com/au/en/book-a-trip/flights/multi-city.html` (or the newer `/en-au/book/flights/multi-city`)
2. Log in (if not already)
3. Toggle **"Book with Rewards"** (Classic Flight Rewards only)
4. Enter origin/destination for Flight 1 (remove Flight 2/3 with the X button)
5. Select a date, then tick **"Flexible with dates for all flights"**
6. Set passenger count
7. Click **"Search Flights"**
8. Results appear as a **calendar view** showing ±14 days (28-day window) with colored ribbons indicating availability per cabin class
9. Click into a specific day to see individual flight options with times, stops, and cabin availability

## Technical Feasibility Assessment

### Option A: Playwright Browser Automation (Recommended)
**Feasibility: HIGH** — This is essentially what the current app already does, just with wrong selectors.

**Pros:**
- Already have working infrastructure (login, browser management, stealth, scheduling)
- Multi-city calendar is a standard web form — no exotic interactions
- Calendar view returns structured data (colored ribbons per day per class)
- Single search gives 28 days of data — very efficient
- Personal use = low request volume, unlikely to trigger anti-bot
- Qantas Platinum login means you see the full availability picture

**Cons:**
- Qantas may use Cloudflare/anti-bot (403 on direct fetch confirms some protection)
- Selectors will need to be discovered via actual browser inspection
- If Qantas updates their UI, selectors break
- Playwright needs Chromium binary (~400MB in Docker)

**Mitigation strategy:**
- Use human-like delays (already implemented)
- Use stealth settings (already implemented)
- Screenshot-on-error for debugging selector changes
- Keep search volume low (every 6-12 hours)

### Option B: Qantas API Interception
**Feasibility: MEDIUM** — Instead of parsing DOM, intercept the XHR/fetch calls the calendar makes.

**Pros:**
- More resilient to UI changes (API contracts change less often)
- Faster — no need to wait for full page render
- Structured JSON response instead of DOM parsing

**Cons:**
- Need to reverse-engineer the API endpoints and auth tokens
- API may have additional anti-bot protections
- Requires keeping auth cookies/tokens fresh
- More complex to implement and debug

### Option C: Third-party Service (seats.aero / seatfinder)
**Feasibility: LOW for this use case** — These services index award availability but:
- Don't support all routes/dates
- May not show Platinum-specific availability
- Cost money for alerts
- Remove the personal control aspect

## Recommended Approach: Option A (Rewrite Scraper)

Rewrite the scraper to use the multi-city calendar workflow. The existing app architecture is sound — only the scraper needs significant changes.

### Implementation Plan

#### Phase 1: Scraper Rewrite (`src/scraper/qantas-scraper.ts`)

**Step 1: Login Flow** (mostly keep existing, refine selectors)
- Navigate to Qantas login or use the multi-city page login prompt
- Handle cookie consent
- Enter FF number, last name, PIN
- Verify login success (look for points balance or member name)
- Add: retry logic, better error detection

**Step 2: Multi-City Calendar Search** (new implementation)
- Navigate to multi-city page
- Remove extra flights (Flight 2, Flight 3) — click X buttons
- Toggle "Book with Rewards"
- Enter origin airport (type + select from dropdown)
- Enter destination airport (type + select from dropdown)
- Click date field, tick "Flexible with dates for all flights"
- Select the target date
- Click "Search Flights"
- Wait for calendar view to load

**Step 3: Calendar Parsing** (new implementation)
- Parse the 28-day calendar grid
- For each day: extract availability ribbon colors per cabin class
- Colors indicate: available (green/colored), unavailable (grey/empty), waitlist (yellow/orange)
- Build a map of `date → { economy, premiumEconomy, business, first }` availability

**Step 4: Day Detail Drilling** (new implementation)
- For days matching user criteria (class + availability), click into the day
- Parse individual flight results:
  - Flight number(s)
  - Operating airline
  - Departure/arrival times
  - Duration
  - Number of stops (for non-stop filter)
  - Points required + taxes
- Navigate back to calendar, repeat for next matching day

**Step 5: Result Filtering**
- Apply user's cabin class filter (Business only, etc.)
- Apply non-stop filter if enabled
- Apply ±3 days toggle if enabled (expand target date by 3 days each side)

#### Phase 2: Route Configuration Updates

**Update route model** to support new fields:
- `flexibleDates: boolean` — ±3 days toggle
- Keep existing: origin, destination, dateStart, dateEnd, cabinClasses, directOnly

**Update UI** (route creation/edit form):
- Add ±3 days toggle
- Clarify that a single date search covers a 28-day window via the calendar

#### Phase 3: Results Display

**Update results table** to show:
- Date
- Route (SYD → SFO)
- Flight number(s)
- Departure → Arrival times
- Duration
- Stops (Direct / 1 stop / etc.)
- Cabin class
- Points required
- Taxes/fees

**Calendar heat map** (nice-to-have):
- Show availability as a calendar grid on the results page
- Color-coded by class availability

#### Phase 4: Selector Discovery & Testing

This is the critical unknown. We need to:
1. Run Playwright in headed mode against the real Qantas site
2. Use DevTools to identify actual selectors for:
   - "Book with Rewards" toggle
   - Flight row add/remove buttons
   - Airport input fields and dropdown
   - "Flexible with dates" checkbox
   - Search button
   - Calendar day cells and availability ribbons
   - Individual flight result cards
3. Build robust selectors (prefer `data-testid`, `aria-label`, or structural selectors over fragile class names)
4. Add screenshot checkpoints at each step for debugging

### Key Selector Discovery Strategy

Since we can't fetch the page directly (403), the selectors need to be discovered at runtime. The approach:

1. **Initial run with screenshots**: Navigate to each step, screenshot, log all visible elements
2. **Fallback selector chains**: Try multiple selector strategies per element (ID → aria-label → text content → structural position)
3. **Self-documenting**: Log which selector matched at each step
4. **Easy update path**: Keep all selectors in a single config object so they can be updated without code changes

```typescript
const SELECTORS = {
  login: {
    ffNumber: ['#ff-number', 'input[name="ffNumber"]', 'input[type="text"]:first-of-type'],
    lastName: ['#last-name', 'input[name="lastName"]', 'input[type="text"]:nth-of-type(2)'],
    pin: ['#pin', 'input[type="password"]'],
    submit: ['button[type="submit"]', 'button:has-text("Log in")'],
  },
  multiCity: {
    bookWithRewards: ['[data-testid="rewards-toggle"]', 'label:has-text("Book with Rewards")', '#rewards-toggle'],
    removeFlight: ['button:has-text("Remove")', '.remove-flight', '[aria-label="Remove flight"]'],
    origin: ['input[placeholder*="From"]', '[data-testid="origin"]', '#origin'],
    destination: ['input[placeholder*="To"]', '[data-testid="destination"]', '#destination'],
    flexibleDates: ['input[type="checkbox"]:near(:text("Flexible"))', 'label:has-text("Flexible with dates")'],
    searchButton: ['button:has-text("Search")', '[data-testid="search-flights"]'],
  },
  calendar: {
    dayCell: ['.calendar-day', '[data-testid="calendar-day"]', 'td.day'],
    availabilityRibbon: ['.availability-ribbon', '.cabin-availability'],
    dayButton: ['button.calendar-day', 'a.calendar-day'],
  },
  results: {
    flightCard: ['.flight-result', '[data-testid="flight-card"]', '.flight-option'],
    flightNumber: ['.flight-number', '[data-testid="flight-number"]'],
    times: ['.departure-time', '.arrival-time'],
    stops: ['.stops-count', ':text("Direct")', ':text("stop")'],
    points: ['.points-required', '[data-testid="points"]'],
    backToCalendar: ['button:has-text("Back")', 'a:has-text("Calendar")'],
  },
};
```

### Risk Mitigation

| Risk | Impact | Mitigation |
|------|--------|------------|
| Selectors wrong | Search fails | Fallback chains + screenshot debugging + selector config |
| Anti-bot blocking | Can't access site | Human delays, stealth mode, low frequency, real browser profile |
| CAPTCHA challenge | Login blocked | Manual first-time login to establish session, then cookie reuse |
| Qantas UI redesign | Selectors break | Centralized selector config, screenshot monitoring |
| Rate limiting | IP blocked | 6-12 hour intervals, single browser session per search batch |

## Summary

The existing app architecture is solid. The main work is **rewriting the scraper** to use the multi-city calendar workflow with proper selectors. The biggest unknown is the exact selectors, which need to be discovered via headed browser inspection. Everything else (database, API, UI, scheduling, notifications) is already built and mostly just needs minor updates.

### Estimated Scope
- **Scraper rewrite**: Major — new search flow, calendar parsing, day drilling
- **Route model update**: Minor — add flexibleDates field
- **UI updates**: Minor — add toggle, update results table
- **Database migration**: Minor — add column
- **Testing**: Manual against real Qantas site (can't unit test selector-dependent code)
