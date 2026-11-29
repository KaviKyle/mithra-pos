import { describe, it, expect, beforeEach, vi } from "vitest";
import "fake-indexeddb/auto";
import { Product } from "../src/types";

// offline.ts imports supabase.ts (which would create a real client) —
// mock the whole module so tests never touch the network.
vi.mock("../src/lib/supabase", () => ({
  getProducts: vi.fn(),
  getProductByBarcode: vi.fn(),
  searchProducts: vi.fn(),
  createSale: vi.fn(),
}));

import { db } from "../src/lib/db";
import {
  cacheProducts,
  queueSale,
  getQueuedSalesCount,
  syncQueuedSales,
  findProductByBarcode,
  findProductsByName,
} from "../src/lib/offline";

const mockProduct = (overrides: Partial<Product> = {}): Product => ({
  id: "p1",
  barcode: "9000001",
  name: "සීනි 1kg",
  category: "grocery",
  sellPrice: 280,
  stockQty: 45,
  reorderLevel: 10,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  ...overrides,
});

const sampleItems = [
  {
    productId: "p1",
    productName: "සීනි 1kg",
    quantity: 2,
    unitPrice: 280,
    lineTotal: 560,
  },
];

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { value, configurable: true });
}

beforeEach(async () => {
  await db.products.clear();
  await db.salesQueue.clear();
});

describe("product cache", () => {
  it("finds a cached product by barcode when offline", async () => {
    setOnline(false);
    await cacheProducts([mockProduct()]);
    const found = await findProductByBarcode("9000001");
    expect(found?.name).toBe("සීනි 1kg");
    setOnline(true);
  });

  it("returns null for an unknown barcode when offline", async () => {
    setOnline(false);
    await cacheProducts([mockProduct()]);
    const found = await findProductByBarcode("9999999");
    expect(found).toBeNull();
    setOnline(true);
  });

  it("searches cached products by name when offline (Sinhala too)", async () => {
    setOnline(false);
    await cacheProducts([
      mockProduct(),
      mockProduct({ id: "p2", barcode: "9000002", name: "පරිප්පු 1kg" }),
      mockProduct({ id: "p3", barcode: "9000003", name: "Hammer" }),
    ]);
    const results = await findProductsByName("සීනි");
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("p1");
    setOnline(true);
  });
});

describe("sales queue", () => {
  it("queues a sale and reports the pending count", async () => {
    await queueSale({ total: 560, paymentMethod: "cash" }, sampleItems);
    expect(await getQueuedSalesCount()).toBe(1);

    await queueSale({ total: 300, paymentMethod: "lankaqr" }, [
      { ...sampleItems[0], quantity: 1, lineTotal: 280 },
    ]);
    expect(await getQueuedSalesCount()).toBe(2);
  });

  it("decrements cached stock when a sale is queued (offline selling stays honest)", async () => {
    await cacheProducts([mockProduct({ stockQty: 45 })]);
    await queueSale({ total: 560, paymentMethod: "cash" }, sampleItems);
    const cached = await db.products.get("p1");
    expect(cached?.stockQty).toBe(43);
  });

  it("never lets cached stock go below zero", async () => {
    await cacheProducts([mockProduct({ stockQty: 1 })]);
    await queueSale({ total: 560, paymentMethod: "cash" }, sampleItems); // qty 2
    const cached = await db.products.get("p1");
    expect(cached?.stockQty).toBe(0);
  });
});

describe("syncQueuedSales", () => {
  it("pushes all queued sales in order and clears the queue", async () => {
    await queueSale({ total: 100, paymentMethod: "cash" }, sampleItems);
    await queueSale({ total: 200, paymentMethod: "card" }, sampleItems);

    const pushed: number[] = [];
    const synced = await syncQueuedSales(async (sale) => {
      pushed.push(sale.total);
    });

    expect(synced).toBe(2);
    expect(pushed).toEqual([100, 200]); // FIFO order preserved
    expect(await getQueuedSalesCount()).toBe(0);
  });

  it("stops at the first failure and keeps the remainder queued", async () => {
    await queueSale({ total: 100, paymentMethod: "cash" }, sampleItems);
    await queueSale({ total: 200, paymentMethod: "cash" }, sampleItems);
    await queueSale({ total: 300, paymentMethod: "cash" }, sampleItems);

    let calls = 0;
    const synced = await syncQueuedSales(async () => {
      calls++;
      if (calls === 2) throw new Error("network down mid-sync");
    });

    expect(synced).toBe(1); // only the first made it
    expect(await getQueuedSalesCount()).toBe(2); // the rest wait for next attempt
  });

  it("returns 0 when the queue is empty", async () => {
    expect(await syncQueuedSales(async () => {})).toBe(0);
  });
});
