// Route query configuration
export interface Route {
  id: number;
  name: string;
  origin: string;
  destination: string;
  dateStart: string;  // YYYY-MM-DD
  dateEnd: string;    // YYYY-MM-DD
  cabinEconomy: boolean;
  cabinPremiumEconomy: boolean;
  cabinBusiness: boolean;
  cabinFirst: boolean;
  directOnly: boolean;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RouteInput {
  name: string;
  origin: string;
  destination: string;
  dateStart: string;
  dateEnd: string;
  cabinEconomy?: boolean;
  cabinPremiumEconomy?: boolean;
  cabinBusiness?: boolean;
  cabinFirst?: boolean;
  directOnly?: boolean;
  enabled?: boolean;
}

// Cabin class types
export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';

// Flight availability result
export interface FlightAvailability {
  id?: number;
  routeId: number;
  searchId: string;
  searchedAt: string;
  flightDate: string;
  departureTime: string | null;
  arrivalTime: string | null;
  flightNumbers: string;
  operatingAirlines: string;
  isDirect: boolean;
  stops: number;
  durationMinutes: number | null;
  cabinClass: CabinClass;
  seatsAvailable: number | null;
  pointsRequired: number | null;
  taxesFees: number | null;
  availabilityHash: string;
  isNew: boolean;
}

// Search run tracking
export interface SearchRun {
  id: string;
  startedAt: string;
  completedAt: string | null;
  status: 'running' | 'completed' | 'failed';
  routesSearched: number;
  newAvailabilityCount: number;
  errorMessage: string | null;
}

// Settings
export interface Settings {
  qantasFFNumber: string;
  qantasLastName: string;
  qantasPin: string;
  emailEnabled: boolean;
  emailTo: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  resendApiKey: string;  // Alternative to SMTP
  scheduleEnabled: boolean;
  scheduleIntervalHours: number;
  headlessMode: boolean;
  humanDelayMin: number;
  humanDelayMax: number;
}

// Availability change detection
export interface AvailabilityChange {
  type: 'new' | 'removed';
  flight: FlightAvailability;
  route: Route;
}

// API response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

// Airport data
export interface Airport {
  code: string;
  name: string;
  city: string;
  country: string;
}

// Common airports for Qantas reward flights
export const COMMON_AIRPORTS: Airport[] = [
  // Australia
  { code: 'SYD', name: 'Sydney Kingsford Smith', city: 'Sydney', country: 'Australia' },
  { code: 'MEL', name: 'Melbourne Tullamarine', city: 'Melbourne', country: 'Australia' },
  { code: 'BNE', name: 'Brisbane', city: 'Brisbane', country: 'Australia' },
  { code: 'PER', name: 'Perth', city: 'Perth', country: 'Australia' },
  { code: 'ADL', name: 'Adelaide', city: 'Adelaide', country: 'Australia' },
  // USA
  { code: 'LAX', name: 'Los Angeles International', city: 'Los Angeles', country: 'USA' },
  { code: 'SFO', name: 'San Francisco International', city: 'San Francisco', country: 'USA' },
  { code: 'JFK', name: 'John F Kennedy International', city: 'New York', country: 'USA' },
  { code: 'DFW', name: 'Dallas/Fort Worth International', city: 'Dallas', country: 'USA' },
  { code: 'ORD', name: "O'Hare International", city: 'Chicago', country: 'USA' },
  { code: 'SEA', name: 'Seattle-Tacoma International', city: 'Seattle', country: 'USA' },
  { code: 'MIA', name: 'Miami International', city: 'Miami', country: 'USA' },
  { code: 'BOS', name: 'Boston Logan International', city: 'Boston', country: 'USA' },
  { code: 'IAD', name: 'Washington Dulles', city: 'Washington DC', country: 'USA' },
  { code: 'HNL', name: 'Honolulu International', city: 'Honolulu', country: 'USA' },
  // Europe
  { code: 'LHR', name: 'London Heathrow', city: 'London', country: 'UK' },
  { code: 'CDG', name: 'Paris Charles de Gaulle', city: 'Paris', country: 'France' },
  { code: 'FRA', name: 'Frankfurt', city: 'Frankfurt', country: 'Germany' },
  { code: 'AMS', name: 'Amsterdam Schiphol', city: 'Amsterdam', country: 'Netherlands' },
  { code: 'FCO', name: 'Rome Fiumicino', city: 'Rome', country: 'Italy' },
  { code: 'MAD', name: 'Madrid Barajas', city: 'Madrid', country: 'Spain' },
  { code: 'BCN', name: 'Barcelona El Prat', city: 'Barcelona', country: 'Spain' },
  // Asia
  { code: 'SIN', name: 'Singapore Changi', city: 'Singapore', country: 'Singapore' },
  { code: 'HKG', name: 'Hong Kong International', city: 'Hong Kong', country: 'Hong Kong' },
  { code: 'NRT', name: 'Tokyo Narita', city: 'Tokyo', country: 'Japan' },
  { code: 'HND', name: 'Tokyo Haneda', city: 'Tokyo', country: 'Japan' },
  { code: 'ICN', name: 'Seoul Incheon', city: 'Seoul', country: 'South Korea' },
  { code: 'BKK', name: 'Bangkok Suvarnabhumi', city: 'Bangkok', country: 'Thailand' },
  // Middle East
  { code: 'DXB', name: 'Dubai International', city: 'Dubai', country: 'UAE' },
  { code: 'DOH', name: 'Hamad International', city: 'Doha', country: 'Qatar' },
  // New Zealand
  { code: 'AKL', name: 'Auckland', city: 'Auckland', country: 'New Zealand' },
  { code: 'CHC', name: 'Christchurch', city: 'Christchurch', country: 'New Zealand' },
  { code: 'WLG', name: 'Wellington', city: 'Wellington', country: 'New Zealand' },
  // Pacific
  { code: 'NAN', name: 'Nadi International', city: 'Nadi', country: 'Fiji' },
];
