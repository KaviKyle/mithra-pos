import { Sale } from "../types";

/**
 * Pure Day Close logic — no Supabase, no React. Fully unit-testable.
 */

export interface DayTotals {
  totalSales: number; // sum of all sale amounts
  salesCount: number; // number of transactions
  cash: number;
  lankaqr: number;
  card: number;
}

/** Aggregate today's sales into totals by payment method. */
export function summarizeSales(
  sales: Pick<Sale, "total" | "paymentMethod">[]
): DayTotals {
  const totals: DayTotals = {
    totalSales: 0,
    salesCount: sales.length,
    cash: 0,
    lankaqr: 0,
    card: 0,
  };
  for (const sale of sales) {
    totals.totalSales += sale.total;
    totals[sale.paymentMethod] += sale.total;
  }
  return totals;
}

/** variance = physical cash in drawer − expected cash from sales. */
export function computeVariance(physicalCash: number, expectedCash: number): number {
  return physicalCash - expectedCash;
}

/** Day Close is locked until this hour (24h). Before it, a PIN override is required. */
export const DAY_CLOSE_HOUR = 18; // 6 PM

/** True when the current time is before the day-close hour. */
export function needsPinOverride(now: Date = new Date()): boolean {
  return now.getHours() < DAY_CLOSE_HOUR;
}

/**
 * Local calendar date as YYYY-MM-DD.
 * (toISOString() would give the UTC date — wrong for Sri Lanka before 5:30 AM.)
 */
export function toLocalDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
