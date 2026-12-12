// Page-view emissions with the Sustainable Web Design Model v4 (CO2.js).
// Shared by the server (audits, savings) and the browser (meter).
import { co2 } from '@tgwf/co2';

const model = new co2({ model: 'swd', version: 4 });

/**
 * Grams CO2e for transferring `bytes`, global grid intensity (494 g/kWh).
 * No green-hosting adjustment: the Greencheck often sees a CDN rather than the
 * origin servers, so green hosting is reported as a separate fact instead
 * (paper, Appendix C).
 */
export function gramsForBytes(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Number(model.perByte(bytes, false));
}

/** SWDM v4 total energy intensity, kWh per GB (operational + embodied). */
export const KWH_PER_GB = 0.3;
export const GRID_G_PER_KWH = 494;

/** Watt-hours for transferring `bytes` under SWDM v4. */
export function whForBytes(bytes: number): number {
  return (bytes / 1e9) * KWH_PER_GB * 1000;
}

/** Digital carbon ratings (sustainablewebdesign.org), upper bounds in g. */
export const RATINGS: ReadonlyArray<{ rating: string; max: number }> = [
  { rating: 'A+', max: 0.04 },
  { rating: 'A', max: 0.079 },
  { rating: 'B', max: 0.145 },
  { rating: 'C', max: 0.209 },
  { rating: 'D', max: 0.278 },
  { rating: 'E', max: 0.359 },
  { rating: 'F', max: Infinity },
];

export function ratingFor(grams: number): string {
  return RATINGS.find((r) => grams <= r.max)!.rating;
}

/** EFWA accreditation limits, grams CO2e per page view. */
export const EFWA_PAGE_LIMIT = 0.35;
export const EFWA_HOME_LIMIT = 1.0;
