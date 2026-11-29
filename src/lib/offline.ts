import { getProducts, getProductByBarcode, searchProducts, createSale } from "./supabase";
import { db, QueuedSaleItem } from "./db";
import { Product, Sale, SaleItem } from "../types";

/**
 * Offline layer — product cache + sales queue.
 *
 * Rules:
 *   - Reads (products, barcode, search): online-first, Dexie cache fallback.
 *   - Sales: recorded online when possible; queued in Dexie when offline
 *     or when the online attempt fails. Synced automatically on reconnect.
 *   - CONFLICT RESOLUTION: a queued sale syncs as a normal sale, which
 *     DECREMENTS server stock by the sold quantity (a delta). It never
 *     writes an absolute stock value, so a stock count done elsewhere
 *     while offline is preserved. Deltas commute; absolutes don't.
 */

export function isOnline(): boolean {
  return navigator.onLine;
}

// ─── Product cache ──────────────────────────────────────────────────

export async function cacheProducts(products: Product[]): Promise<void> {
  await db.products.clear();
  await db.products.bulkPut(products);
}

/**
 * Online-first product list. When online, fetches fresh data AND warms
 * the offline cache (this is what keeps the catalog available offline).
 * When offline (or the fetch fails), serves the cache.
 */
export async function getProductsOfflineFirst(): Promise<Product[]> {
  if (isOnline()) {
    try {
      const products = await getProducts();
      await cacheProducts(products);
      return products;
    } catch (err) {
      console.error("getProducts failed, falling back to cache:", err);
    }
  }
  return db.products.orderBy("name").toArray();
}

/** Barcode lookup — online-first, cache fallback. */
export async function findProductByBarcode(barcode: string): Promise<Product | null> {
  if (isOnline()) {
    try {
      return await getProductByBarcode(barcode);
    } catch (err) {
      console.error("Barcode lookup failed, falling back to cache:", err);
    }
  }
  const cached = await db.products.where("barcode").equals(barcode).first();
  return cached ?? null;
}

/** Name search — online-first, cache fallback. */
export async function findProductsByName(query: string): Promise<Product[]> {
  if (isOnline()) {
    try {
      return await searchProducts(query);
    } catch (err) {
      console.error("Name search failed, falling back to cache:", err);
    }
  }
  const q = query.toLowerCase();
  const all = await db.products.toArray();
  return all.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 10);
}

// ─── Sales: record online or queue ──────────────────────────────────

export interface RecordSaleResult {
  queued: boolean;
}

/**
 * The single entry point SellScreen uses for every sale.
 * Online  → straight to Supabase (and cache stock updated).
 * Offline → queued in Dexie; dad keeps selling, sync happens later.
 */
export async function recordSale(
  sale: Omit<Sale, "id" | "timestamp" | "items">,
  items: Omit<SaleItem, "id">[]
): Promise<RecordSaleResult> {
  if (isOnline()) {
    try {
      await createSale(sale, items);
      await decrementCachedStock(items);
      return { queued: false };
    } catch (err) {
      console.error("Online sale failed, queueing instead:", err);
    }
  }
  await queueSale(sale, items);
  return { queued: true };
}

/** Queue a sale in Dexie and reflect the stock change in the local cache. */
export async function queueSale(
  sale: Omit<Sale, "id" | "timestamp" | "items">,
  items: Omit<SaleItem, "id">[]
): Promise<void> {
  const queuedItems: QueuedSaleItem[] = items.map((item) => ({
    productId: item.productId,
    productName: item.productName,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.lineTotal,
  }));

  await db.salesQueue.add({
    total: sale.total,
    paymentMethod: sale.paymentMethod,
    cashReceived: sale.cashReceived,
    changeAmount: sale.changeAmount,
    items: queuedItems,
    createdAt: new Date().toISOString(),
  });

  await decrementCachedStock(items);
}

/** Reflect a sale's stock change in the cached catalog (never below 0). */
async function decrementCachedStock(items: Omit<SaleItem, "id">[]): Promise<void> {
  for (const item of items) {
    const cached = await db.products.get(item.productId);
    if (cached) {
      await db.products.update(item.productId, {
        stockQty: Math.max(0, cached.stockQty - item.quantity),
      });
    }
  }
}

export async function getQueuedSalesCount(): Promise<number> {
  return db.salesQueue.count();
}

// ─── Sync ───────────────────────────────────────────────────────────

type PushFn = (
  sale: Omit<Sale, "id" | "timestamp" | "items">,
  items: Omit<SaleItem, "id">[]
) => Promise<unknown>;

/**
 * Pushes queued sales to Supabase in FIFO order.
 * Stops at the first failure — the remainder stays queued for the next
 * attempt (prevents partial/out-of-order state). Returns count synced.
 * The push function is injectable for testing.
 */
export async function syncQueuedSales(
  push: PushFn = async (sale, items) => {
    await createSale(sale, items);
  }
): Promise<number> {
  const pending = await db.salesQueue.orderBy("id").toArray();
  let synced = 0;

  for (const queued of pending) {
    try {
      await push(
        {
          total: queued.total,
          paymentMethod: queued.paymentMethod,
          cashReceived: queued.cashReceived,
          changeAmount: queued.changeAmount,
        },
        queued.items
      );
      await db.salesQueue.delete(queued.id!);
      synced++;
    } catch (err) {
      console.error(`Sync failed for queued sale #${queued.id}, will retry later:`, err);
      break;
    }
  }

  return synced;
}
