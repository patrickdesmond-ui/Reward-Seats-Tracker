import crypto from 'crypto';
import { FlightAvailability, AvailabilityChange, Route } from '../types';
import { getPreviousAvailabilityHashes } from '../database/db';

/**
 * Generate a unique hash for a flight availability record.
 * This is used to detect if we've seen this exact availability before.
 */
export function generateAvailabilityHash(flight: Omit<FlightAvailability, 'id' | 'searchId' | 'searchedAt' | 'availabilityHash' | 'isNew'>): string {
  const data = [
    flight.routeId,
    flight.flightDate,
    flight.flightNumbers,
    flight.cabinClass,
    flight.isDirect,
    flight.stops,
  ].join('|');

  return crypto.createHash('md5').update(data).digest('hex').substring(0, 16);
}

/**
 * Detect which flights are new (not seen before) for a given route.
 */
export function detectNewAvailability(
  route: Route,
  currentFlights: FlightAvailability[]
): AvailabilityChange[] {
  const previousHashes = getPreviousAvailabilityHashes(route.id);
  const changes: AvailabilityChange[] = [];

  for (const flight of currentFlights) {
    if (!previousHashes.has(flight.availabilityHash)) {
      changes.push({
        type: 'new',
        flight,
        route,
      });
    }
  }

  return changes;
}

/**
 * Check if a flight matches the route's cabin class filters.
 */
export function matchesCabinClassFilter(route: Route, cabinClass: string): boolean {
  switch (cabinClass.toLowerCase()) {
    case 'economy':
      return route.cabinEconomy;
    case 'premium_economy':
    case 'premium economy':
      return route.cabinPremiumEconomy;
    case 'business':
      return route.cabinBusiness;
    case 'first':
      return route.cabinFirst;
    default:
      return false;
  }
}

/**
 * Filter flights based on route preferences.
 */
export function filterFlightsByRoutePreferences(
  route: Route,
  flights: FlightAvailability[]
): FlightAvailability[] {
  return flights.filter(flight => {
    // Check cabin class filter
    if (!matchesCabinClassFilter(route, flight.cabinClass)) {
      return false;
    }

    // Check direct only filter
    if (route.directOnly && !flight.isDirect) {
      return false;
    }

    // Check date range
    const flightDate = new Date(flight.flightDate);
    const startDate = new Date(route.dateStart);
    const endDate = new Date(route.dateEnd);

    if (flightDate < startDate || flightDate > endDate) {
      return false;
    }

    return true;
  });
}
