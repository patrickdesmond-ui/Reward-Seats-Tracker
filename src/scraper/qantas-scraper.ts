import { chromium, Browser, Page, BrowserContext } from 'playwright';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { Route, FlightAvailability, Settings, CabinClass } from '../types';
import { generateAvailabilityHash } from '../diff/detector';
import { getSettings } from '../database/db';

const QANTAS_BASE_URL = 'https://www.qantas.com';
const QANTAS_MULTI_CITY_URL = `${QANTAS_BASE_URL}/au/en/book-a-trip/flights/multi-city.html`;
const QANTAS_REWARD_SEARCH_URL = `${QANTAS_BASE_URL}/au/en/book-a-trip/flights.html`;

interface ScraperResult {
  success: boolean;
  flights: FlightAvailability[];
  error?: string;
  screenshot?: string;
}

interface ScraperOptions {
  headless?: boolean;
  humanDelayMin?: number;
  humanDelayMax?: number;
  screenshotOnError?: boolean;
}

export class QantasScraper {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private settings: Settings;
  private options: ScraperOptions;
  private isLoggedIn: boolean = false;

  constructor(options?: ScraperOptions) {
    this.settings = getSettings();
    this.options = {
      headless: options?.headless ?? this.settings.headlessMode,
      humanDelayMin: options?.humanDelayMin ?? this.settings.humanDelayMin,
      humanDelayMax: options?.humanDelayMax ?? this.settings.humanDelayMax,
      screenshotOnError: options?.screenshotOnError ?? true,
    };
  }

  /**
   * Initialize the browser and create a new page.
   */
  async initialize(): Promise<void> {
    this.browser = await chromium.launch({
      headless: this.options.headless,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ],
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1920, height: 1080 },
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'en-AU',
      timezoneId: 'Australia/Sydney',
    });

    // Add stealth scripts (runs in browser context)
    await this.context.addInitScript(`
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
      Object.defineProperty(navigator, 'languages', { get: () => ['en-AU', 'en-US', 'en'] });
    `);

    this.page = await this.context.newPage();
  }

  /**
   * Close the browser and clean up resources.
   */
  async close(): Promise<void> {
    if (this.page) await this.page.close();
    if (this.context) await this.context.close();
    if (this.browser) await this.browser.close();
    this.page = null;
    this.context = null;
    this.browser = null;
    this.isLoggedIn = false;
  }

  /**
   * Human-like delay between actions.
   */
  private async humanDelay(minMs?: number, maxMs?: number): Promise<void> {
    const min = minMs ?? this.options.humanDelayMin ?? 2000;
    const max = maxMs ?? this.options.humanDelayMax ?? 5000;
    const delay = Math.random() * (max - min) + min;
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  /**
   * Type text with human-like delays between keystrokes.
   */
  private async humanType(selector: string, text: string): Promise<void> {
    if (!this.page) throw new Error('Page not initialized');

    const element = this.page.locator(selector);
    await element.click();
    await this.humanDelay(100, 300);

    for (const char of text) {
      await element.type(char, { delay: Math.random() * 100 + 50 });
    }
  }

  /**
   * Take a screenshot for debugging.
   */
  private async takeScreenshot(name: string): Promise<string> {
    if (!this.page) throw new Error('Page not initialized');

    const filename = `${name}-${Date.now()}.png`;
    const filepath = path.join(__dirname, '../../screenshots', filename);
    await this.page.screenshot({ path: filepath, fullPage: true });
    return filepath;
  }

  /**
   * Log into Qantas Frequent Flyer using FF number, last name, and PIN.
   * Uses the multi-city booking page which has a clear "Log in to book with rewards" link.
   */
  async login(): Promise<{ success: boolean; error?: string }> {
    if (!this.page) {
      await this.initialize();
    }

    const settings = getSettings();

    if (!settings.qantasFFNumber || !settings.qantasLastName || !settings.qantasPin) {
      return { success: false, error: 'Qantas credentials not configured (need FF number, last name, and PIN)' };
    }

    try {
      // Navigate to multi-city booking page which has a clear login link for rewards
      console.log('Navigating to Qantas multi-city booking page...');
      await this.page!.goto(QANTAS_MULTI_CITY_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await this.humanDelay();

      // Accept cookies if prompted
      try {
        const cookieButton = this.page!.locator('button:has-text("Accept all cookies"), button:has-text("Accept")');
        if (await cookieButton.isVisible({ timeout: 3000 })) {
          await cookieButton.click();
          await this.humanDelay(500, 1000);
        }
      } catch {
        // Cookie banner not present, continue
      }

      // Click "Log in to book with rewards" or similar link
      // Use more specific selectors to avoid matching hidden menu items
      console.log('Looking for rewards login link...');
      const rewardsLoginLink = this.page!.locator('a:visible:has-text("Log in to book with rewards"), a:visible:has-text("Log in to book Classic"), a:visible:has-text("book with points"), a:visible:has-text("Use points")').first();

      // If not found, try looking in the booking form area specifically
      if (!await rewardsLoginLink.isVisible({ timeout: 5000 }).catch(() => false)) {
        console.log('Trying alternative selectors...');
        const altLink = this.page!.locator('.flight-search a:has-text("Log in"), .booking-widget a:has-text("Log in"), form a:has-text("Log in"), [class*="booking"] a:has-text("rewards"), [class*="search"] a:has-text("rewards")').first();
        await altLink.waitFor({ timeout: 10000 });
        await altLink.click();
      } else {
        await rewardsLoginLink.click();
      }
      await this.humanDelay(2000, 3000);

      // Wait for login form to appear
      console.log('Waiting for login form...');
      // Try multiple possible selectors for the FF number input
      await this.page!.waitForSelector('input[id*="ffn"], input[id*="member"], input[name*="member"], input[placeholder*="Frequent Flyer" i], input[placeholder*="membership" i]', { timeout: 20000 });

      // Enter FF Number
      console.log('Entering FF number...');
      const ffInput = this.page!.locator('input[id*="ffn"], input[id*="member"], input[name*="member"], input[placeholder*="Frequent Flyer" i], input[placeholder*="membership" i]').first();
      await ffInput.click();
      await ffInput.fill(settings.qantasFFNumber);
      await this.humanDelay(500, 1000);

      // Enter Last Name
      console.log('Entering last name...');
      const lastNameInput = this.page!.locator('input[id*="lastName"], input[id*="surname"], input[name*="lastName"], input[name*="surname"], input[placeholder*="Last name" i], input[placeholder*="Surname" i]').first();
      await lastNameInput.click();
      await lastNameInput.fill(settings.qantasLastName);
      await this.humanDelay(500, 1000);

      // Enter PIN
      console.log('Entering PIN...');
      const pinInput = this.page!.locator('input[type="password"], input[id*="pin"], input[name*="pin"], input[placeholder*="PIN" i]').first();
      await pinInput.click();
      await pinInput.fill(settings.qantasPin);
      await this.humanDelay(500, 1000);

      // Submit login
      console.log('Submitting login...');
      const submitButton = this.page!.locator('button[type="submit"], button:has-text("Log in"), button:has-text("Sign in"), button:has-text("Continue")').first();
      await submitButton.click();

      // Wait for login to complete - look for redirect or logged-in indicators
      console.log('Waiting for login to complete...');
      await this.humanDelay(3000, 5000);

      // Check if we're now on a page that indicates successful login
      // This could be a redirect back to booking or showing points balance
      try {
        // Wait for either: back on booking page, or see points/member info
        await this.page!.waitForSelector('[data-testid="header-user-menu"], .points-balance, :has-text("Classic Flight Rewards"), :has-text("Points"), .logged-in', { timeout: 20000 });
        console.log('Login successful!');
        this.isLoggedIn = true;
        return { success: true };
      } catch {
        // Check for error messages
        const errorElement = this.page!.locator('.error-message, .alert-error, [role="alert"], .error, .invalid-feedback, .form-error').first();
        if (await errorElement.isVisible({ timeout: 2000 })) {
          const errorText = await errorElement.textContent();
          return { success: false, error: errorText || 'Login failed' };
        }

        // Take a screenshot to help debug
        await this.takeScreenshot('login-status-unknown');
        return { success: false, error: 'Login failed - could not verify logged in state' };
      }
    } catch (error: any) {
      console.error('Login error:', error.message);
      if (this.options.screenshotOnError) {
        await this.takeScreenshot('login-error');
      }
      return { success: false, error: error.message };
    }
  }

  /**
   * Search for reward seat availability on a specific route and date.
   */
  async searchAvailability(route: Route, searchDate: string, searchId: string): Promise<ScraperResult> {
    if (!this.page) {
      return { success: false, flights: [], error: 'Browser not initialized' };
    }

    if (!this.isLoggedIn) {
      const loginResult = await this.login();
      if (!loginResult.success) {
        return { success: false, flights: [], error: `Login failed: ${loginResult.error}` };
      }
    }

    try {
      console.log(`Searching ${route.origin} → ${route.destination} for ${searchDate}...`);

      // Navigate to reward booking page
      await this.page.goto(QANTAS_REWARD_SEARCH_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await this.humanDelay();

      // Select "Use points" / Classic Reward option
      console.log('Selecting Classic Reward...');
      const usePointsTab = this.page.locator('button:has-text("Use points"), [data-testid="use-points-tab"], label:has-text("Classic Flight Reward")').first();
      if (await usePointsTab.isVisible({ timeout: 5000 })) {
        await usePointsTab.click();
        await this.humanDelay(500, 1000);
      }

      // Select one-way flight
      const oneWayOption = this.page.locator('label:has-text("One way"), input[value="one-way"], [data-testid="one-way-option"]').first();
      if (await oneWayOption.isVisible({ timeout: 3000 })) {
        await oneWayOption.click();
        await this.humanDelay(300, 600);
      }

      // Enter origin
      console.log(`Entering origin: ${route.origin}...`);
      const originInput = this.page.locator('input[placeholder*="From"], input[aria-label*="From"], [data-testid="origin-input"]').first();
      await originInput.click();
      await originInput.fill('');
      await this.humanType('input[placeholder*="From"], input[aria-label*="From"], [data-testid="origin-input"]', route.origin);
      await this.humanDelay(1000, 2000);

      // Select from dropdown
      const originOption = this.page.locator(`li:has-text("${route.origin}"), [data-testid="airport-option"]:has-text("${route.origin}")`).first();
      if (await originOption.isVisible({ timeout: 5000 })) {
        await originOption.click();
        await this.humanDelay(300, 600);
      }

      // Enter destination
      console.log(`Entering destination: ${route.destination}...`);
      const destInput = this.page.locator('input[placeholder*="To"], input[aria-label*="To"], [data-testid="destination-input"]').first();
      await destInput.click();
      await destInput.fill('');
      await this.humanType('input[placeholder*="To"], input[aria-label*="To"], [data-testid="destination-input"]', route.destination);
      await this.humanDelay(1000, 2000);

      // Select from dropdown
      const destOption = this.page.locator(`li:has-text("${route.destination}"), [data-testid="airport-option"]:has-text("${route.destination}")`).first();
      if (await destOption.isVisible({ timeout: 5000 })) {
        await destOption.click();
        await this.humanDelay(300, 600);
      }

      // Select date
      console.log(`Selecting date: ${searchDate}...`);
      const dateInput = this.page.locator('input[placeholder*="Date"], [data-testid="date-input"], .date-picker-trigger').first();
      await dateInput.click();
      await this.humanDelay(500, 1000);

      // Navigate to correct month and select date
      // This is simplified - actual implementation may need to handle month navigation
      const dateButton = this.page.locator(`button[data-date="${searchDate}"], [aria-label*="${searchDate}"]`).first();
      if (await dateButton.isVisible({ timeout: 5000 })) {
        await dateButton.click();
        await this.humanDelay(300, 600);
      }

      // Click search
      console.log('Clicking search...');
      const searchButton = this.page.locator('button:has-text("Search"), button[type="submit"]:has-text("Search"), [data-testid="search-button"]').first();
      await searchButton.click();

      // Wait for results
      console.log('Waiting for results...');
      await this.humanDelay(5000, 8000);

      // Parse results
      const flights = await this.parseSearchResults(route, searchDate, searchId);

      return { success: true, flights };
    } catch (error: any) {
      console.error('Search error:', error.message);
      let screenshotPath: string | undefined;
      if (this.options.screenshotOnError) {
        screenshotPath = await this.takeScreenshot('search-error');
      }
      return { success: false, flights: [], error: error.message, screenshot: screenshotPath };
    }
  }

  /**
   * Parse the search results page and extract flight availability.
   */
  private async parseSearchResults(route: Route, searchDate: string, searchId: string): Promise<FlightAvailability[]> {
    if (!this.page) return [];

    const flights: FlightAvailability[] = [];

    try {
      // Wait for flight results to load
      await this.page.waitForSelector('.flight-result, [data-testid="flight-card"], .flight-option', { timeout: 30000 });

      // Get all flight cards
      const flightCards = await this.page.locator('.flight-result, [data-testid="flight-card"], .flight-option').all();

      console.log(`Found ${flightCards.length} flight results`);

      for (const card of flightCards) {
        try {
          // Extract flight details - these selectors need to be updated based on actual Qantas page structure
          const flightNumber = await card.locator('.flight-number, [data-testid="flight-number"]').textContent() || '';
          const airline = await card.locator('.airline-name, [data-testid="airline"]').textContent() || '';
          const departureTime = await card.locator('.departure-time, [data-testid="departure-time"]').textContent() || '';
          const arrivalTime = await card.locator('.arrival-time, [data-testid="arrival-time"]').textContent() || '';
          const duration = await card.locator('.duration, [data-testid="duration"]').textContent() || '';
          const stops = await card.locator('.stops, [data-testid="stops"]').textContent() || '';

          // Check availability for each cabin class
          const cabinClasses: CabinClass[] = ['economy', 'premium_economy', 'business', 'first'];

          for (const cabinClass of cabinClasses) {
            // Check if this cabin class has availability
            const cabinSelector = `.cabin-${cabinClass}, [data-cabin="${cabinClass}"], .${cabinClass}-availability`;
            const cabinElement = card.locator(cabinSelector);

            if (await cabinElement.isVisible({ timeout: 1000 }).catch(() => false)) {
              const pointsText = await cabinElement.locator('.points, [data-testid="points"]').textContent() || '';
              const points = parseInt(pointsText.replace(/\D/g, '')) || null;

              const isDirect = !stops || stops.toLowerCase().includes('direct') || stops === '0';
              const stopsCount = isDirect ? 0 : parseInt(stops.replace(/\D/g, '')) || 1;

              const flight: FlightAvailability = {
                routeId: route.id,
                searchId,
                searchedAt: new Date().toISOString(),
                flightDate: searchDate,
                departureTime: departureTime.trim(),
                arrivalTime: arrivalTime.trim(),
                flightNumbers: flightNumber.trim(),
                operatingAirlines: airline.trim(),
                isDirect,
                stops: stopsCount,
                durationMinutes: parseDuration(duration),
                cabinClass,
                seatsAvailable: null,
                pointsRequired: points,
                taxesFees: null,
                availabilityHash: '',
                isNew: true,
              };

              // Generate hash after creating the flight object
              flight.availabilityHash = generateAvailabilityHash(flight);
              flights.push(flight);
            }
          }
        } catch (cardError) {
          console.warn('Error parsing flight card:', cardError);
        }
      }
    } catch (error) {
      console.warn('Error parsing search results:', error);
      // Take screenshot for debugging
      if (this.options.screenshotOnError) {
        await this.takeScreenshot('parse-error');
      }
    }

    return flights;
  }

  /**
   * Test login credentials without performing a full search.
   */
  async testLogin(): Promise<{ success: boolean; error?: string }> {
    try {
      await this.initialize();
      const result = await this.login();
      return result;
    } finally {
      await this.close();
    }
  }
}

/**
 * Parse duration string like "13h 45m" to minutes.
 */
function parseDuration(duration: string): number | null {
  if (!duration) return null;

  const match = duration.match(/(\d+)h\s*(\d+)?m?/i);
  if (match) {
    const hours = parseInt(match[1]) || 0;
    const minutes = parseInt(match[2]) || 0;
    return hours * 60 + minutes;
  }

  return null;
}

// Export a singleton-like function for easy use
export async function searchRouteAvailability(
  route: Route,
  searchId: string,
  onProgress?: (message: string) => void
): Promise<ScraperResult> {
  const scraper = new QantasScraper();
  const allFlights: FlightAvailability[] = [];
  let lastError: string | undefined;

  try {
    await scraper.initialize();
    onProgress?.('Browser initialized');

    const loginResult = await scraper.login();
    if (!loginResult.success) {
      return { success: false, flights: [], error: loginResult.error };
    }
    onProgress?.('Logged in successfully');

    // Search for each date in the range
    const startDate = new Date(route.dateStart);
    const endDate = new Date(route.dateEnd);
    const currentDate = new Date(startDate);

    while (currentDate <= endDate) {
      const dateStr = currentDate.toISOString().split('T')[0];
      onProgress?.(`Searching ${route.origin} → ${route.destination} for ${dateStr}`);

      const result = await scraper.searchAvailability(route, dateStr, searchId);

      if (result.success) {
        allFlights.push(...result.flights);
      } else {
        lastError = result.error;
        console.warn(`Search failed for ${dateStr}: ${result.error}`);
      }

      // Move to next week (Qantas shows ~7 days at a time in calendar view)
      currentDate.setDate(currentDate.getDate() + 7);

      // Add delay between searches
      await new Promise(resolve => setTimeout(resolve, 5000));
    }

    return {
      success: allFlights.length > 0 || !lastError,
      flights: allFlights,
      error: lastError,
    };
  } finally {
    await scraper.close();
  }
}
