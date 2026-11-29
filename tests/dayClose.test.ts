import { describe, it, expect } from "vitest";
import {
  summarizeSales,
  computeVariance,
  needsPinOverride,
  toLocalDateString,
  DAY_CLOSE_HOUR,
} from "../src/lib/dayClose";

describe("summarizeSales", () => {
  it("handles an empty day", () => {
    const totals = summarizeSales([]);
    expect(totals.totalSales).toBe(0);
    expect(totals.salesCount).toBe(0);
    expect(totals.cash).toBe(0);
    expect(totals.lankaqr).toBe(0);
    expect(totals.card).toBe(0);
  });

  it("totals by payment method", () => {
    const totals = summarizeSales([
      { total: 500, paymentMethod: "cash" },
      { total: 300, paymentMethod: "cash" },
      { total: 1200, paymentMethod: "lankaqr" },
      { total: 2500, paymentMethod: "card" },
    ]);
    expect(totals.salesCount).toBe(4);
    expect(totals.totalSales).toBe(4500);
    expect(totals.cash).toBe(800);
    expect(totals.lankaqr).toBe(1200);
    expect(totals.card).toBe(2500);
  });

  it("handles a single sale", () => {
    const totals = summarizeSales([{ total: 150, paymentMethod: "lankaqr" }]);
    expect(totals.salesCount).toBe(1);
    expect(totals.totalSales).toBe(150);
    expect(totals.lankaqr).toBe(150);
    expect(totals.cash).toBe(0);
  });
});

describe("computeVariance", () => {
  it("is zero when drawer matches cash sales", () => {
    expect(computeVariance(5000, 5000)).toBe(0);
  });

  it("is positive when cash is over", () => {
    expect(computeVariance(5200, 5000)).toBe(200);
  });

  it("is negative when cash is short", () => {
    expect(computeVariance(4800, 5000)).toBe(-200);
  });

  it("handles zero cash sales", () => {
    expect(computeVariance(0, 0)).toBe(0);
    expect(computeVariance(500, 0)).toBe(500);
  });
});

describe("needsPinOverride", () => {
  it("requires PIN before the close hour", () => {
    const morning = new Date(2026, 0, 15, 9, 30);
    expect(needsPinOverride(morning)).toBe(true);
  });

  it("requires PIN one minute before the close hour", () => {
    const almost = new Date(2026, 0, 15, DAY_CLOSE_HOUR - 1, 59);
    expect(needsPinOverride(almost)).toBe(true);
  });

  it("allows closing at the close hour", () => {
    const sixPm = new Date(2026, 0, 15, DAY_CLOSE_HOUR, 0);
    expect(needsPinOverride(sixPm)).toBe(false);
  });

  it("allows closing after the close hour", () => {
    const night = new Date(2026, 0, 15, 21, 45);
    expect(needsPinOverride(night)).toBe(false);
  });
});

describe("toLocalDateString", () => {
  it("formats as YYYY-MM-DD", () => {
    const d = new Date(2026, 0, 5, 14, 30); // Jan 5 2026, local time
    expect(toLocalDateString(d)).toBe("2026-01-05");
  });

  it("zero-pads month and day", () => {
    const d = new Date(2026, 8, 9, 8, 0); // Sep 9 2026
    expect(toLocalDateString(d)).toBe("2026-09-09");
  });

  it("uses local time, not UTC (SL is UTC+5:30)", () => {
    // 2 AM local on the 10th — UTC would still say the 9th
    const d = new Date(2026, 4, 10, 2, 0);
    expect(toLocalDateString(d)).toBe("2026-05-10");
  });
});
