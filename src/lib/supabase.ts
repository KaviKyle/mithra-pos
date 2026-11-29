import { createClient } from "@supabase/supabase-js";
import { Product, Sale, SaleItem, DailyClosure } from "../types";
import { toLocalDateString } from "./dayClose";

/** Local midnight → next local midnight as ISO range for "today" queries. */
function todayRange(): { start: string; end: string } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start: start.toISOString(), end: end.toISOString() };
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "";
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

export const supabase = createClient(supabaseUrl, supabaseKey);

// ─── Products ───────────────────────────────────────────────────────

export async function getProducts(): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("name");
  if (error) throw error;
  return (data || []).map(fromDbProduct);
}

export async function getProductByBarcode(barcode: string): Promise<Product | null> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("barcode", barcode)
    .single();
  if (error && error.code !== "PGRST116") throw error;
  return data ? fromDbProduct(data) : null;
}

export async function searchProducts(query: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .ilike("name", `%${query}%`)
    .limit(10);
  if (error) throw error;
  return (data || []).map(fromDbProduct);
}

export async function createProduct(product: Omit<Product, "id" | "createdAt" | "updatedAt">): Promise<Product> {
  const { data, error } = await supabase
    .from("products")
    .insert(toDbProduct(product))
    .select()
    .single();
  if (error) throw error;
  return fromDbProduct(data);
}

export async function updateStock(productId: string, newQty: number): Promise<void> {
  const { error } = await supabase
    .from("products")
    .update({ stock_qty: newQty, updated_at: new Date().toISOString() })
    .eq("id", productId);
  if (error) throw error;
}

// ─── Internal Barcodes (9000000–9999999) ────────────────────────────

const INTERNAL_BARCODE_MIN = 9000000;
const INTERNAL_BARCODE_MAX = 9999999;

/**
 * Returns the next available internal barcode in the 9000000+ range.
 * Barcodes are TEXT in the DB and real EAN/UPC codes can also start with 9,
 * so we filter strictly to 7-digit codes inside the reserved range.
 */
export async function getNextInternalBarcode(): Promise<string> {
  const { data, error } = await supabase
    .from("products")
    .select("barcode")
    .like("barcode", "9%");
  if (error) throw error;

  let max = INTERNAL_BARCODE_MIN - 1;
  for (const row of data || []) {
    const b = String(row.barcode ?? "");
    if (!/^\d{7}$/.test(b)) continue;
    const n = parseInt(b, 10);
    if (n >= INTERNAL_BARCODE_MIN && n <= INTERNAL_BARCODE_MAX && n > max) {
      max = n;
    }
  }

  const next = max + 1;
  if (next > INTERNAL_BARCODE_MAX) {
    throw new Error("Internal barcode range (9000000-9999999) exhausted");
  }
  return String(next);
}

// ─── Stock Counts ───────────────────────────────────────────────────

export interface StockCountEntry {
  productId: string;
  previousQty: number;
  newQty: number;
}

/**
 * Applies a stock count walk: updates each product's stock_qty and
 * writes an audit row to stock_counts for every item.
 */
export async function applyStockCounts(entries: StockCountEntry[]): Promise<void> {
  for (const entry of entries) {
    await updateStock(entry.productId, entry.newQty);

    const { error } = await supabase.from("stock_counts").insert({
      product_id: entry.productId,
      previous_qty: entry.previousQty,
      new_qty: entry.newQty,
    });
    if (error) throw error;
  }
}

// ─── Sales ──────────────────────────────────────────────────────────

export async function createSale(
  sale: Omit<Sale, "id" | "timestamp" | "items">,
  items: Omit<SaleItem, "id">[]
): Promise<Sale> {
  const { data: saleData, error: saleError } = await supabase
    .from("sales")
    .insert({
      total: sale.total,
      payment_method: sale.paymentMethod,
      cash_received: sale.cashReceived,
      change_amount: sale.changeAmount,
    })
    .select()
    .single();
  if (saleError) throw saleError;

  const saleItems = items.map((item) => ({
    sale_id: saleData.id,
    product_id: item.productId,
    quantity: item.quantity,
    unit_price: item.unitPrice,
    line_total: item.lineTotal,
  }));

  const { data: insertedItems, error: itemsError } = await supabase
    .from("sale_items")
    .insert(saleItems)
    .select();
  if (itemsError) throw itemsError;

  // Attach the DB-generated ids to the items we return (insert order is preserved)
  const returnedItems: SaleItem[] = items.map((item, i) => ({
    ...item,
    id: insertedItems?.[i] ? String(insertedItems[i].id) : `local-${i}`,
  }));

  // Decrement stock for each item
  for (const item of items) {
    const { data: product } = await supabase
      .from("products")
      .select("stock_qty")
      .eq("id", item.productId)
      .single();
    if (product) {
      await supabase
        .from("products")
        .update({ stock_qty: product.stock_qty - item.quantity })
        .eq("id", item.productId);
    }
  }

  return {
    id: saleData.id,
    timestamp: saleData.created_at,
    total: saleData.total,
    paymentMethod: saleData.payment_method,
    cashReceived: saleData.cash_received,
    changeAmount: saleData.change_amount,
    items: returnedItems,
  };
}

/** All of today's sales (newest last). Items are not fetched — use sale_items if needed. */
export async function getTodaySales(): Promise<Sale[]> {
  const { start, end } = todayRange();
  const { data, error } = await supabase
    .from("sales")
    .select("*")
    .gte("timestamp", start)
    .lt("timestamp", end)
    .order("timestamp");
  if (error) throw error;
  return (data || []).map(fromDbSale);
}

/** Count of today's sales — cheap head-only query for the Home screen. */
export async function getTodaySalesCount(): Promise<number> {
  const { start, end } = todayRange();
  const { count, error } = await supabase
    .from("sales")
    .select("id", { count: "exact", head: true })
    .gte("timestamp", start)
    .lt("timestamp", end);
  if (error) throw error;
  return count ?? 0;
}

// ─── Daily Closures ─────────────────────────────────────────────────

export interface CloseDayInput {
  date: string; // local YYYY-MM-DD
  totalSales: number;
  totalCash: number;
  totalLankaqr: number;
  totalCard: number;
  physicalCash: number;
  variance: number;
}

/**
 * Closes the day: upserts the daily_closures row (one per date) and
 * marks all of today's sales as closed.
 */
export async function closeDay(input: CloseDayInput): Promise<void> {
  const { error } = await supabase.from("daily_closures").upsert(
    {
      date: input.date,
      total_sales: input.totalSales,
      total_cash: input.totalCash,
      total_lankaqr: input.totalLankaqr,
      total_card: input.totalCard,
      physical_cash: input.physicalCash,
      variance: input.variance,
      is_closed: true,
      closed_at: new Date().toISOString(),
    },
    { onConflict: "date" }
  );
  if (error) throw error;

  const { start, end } = todayRange();
  const { error: salesError } = await supabase
    .from("sales")
    .update({ is_closed: true })
    .gte("timestamp", start)
    .lt("timestamp", end)
    .eq("is_closed", false);
  if (salesError) throw salesError;
}

export async function getTodayClosure(): Promise<DailyClosure | null> {
  const today = toLocalDateString();
  const { data, error } = await supabase
    .from("daily_closures")
    .select("*")
    .eq("date", today)
    .single();
  if (error && error.code !== "PGRST116") throw error;
  return data ? fromDbClosure(data) : null;
}

// ─── DB Mappers ─────────────────────────────────────────────────────

function fromDbProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    barcode: row.barcode ? String(row.barcode) : null,
    name: String(row.name),
    category: String(row.category) as Product["category"],
    sellPrice: Number(row.sell_price),
    stockQty: Number(row.stock_qty),
    reorderLevel: Number(row.reorder_level),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function toDbProduct(product: Omit<Product, "id" | "createdAt" | "updatedAt">): Record<string, unknown> {
  return {
    barcode: product.barcode,
    name: product.name,
    category: product.category,
    sell_price: product.sellPrice,
    stock_qty: product.stockQty,
    reorder_level: product.reorderLevel,
  };
}

function fromDbSale(row: Record<string, unknown>): Sale {
  return {
    id: String(row.id),
    timestamp: String(row.timestamp ?? row.created_at),
    total: Number(row.total),
    paymentMethod: String(row.payment_method) as Sale["paymentMethod"],
    cashReceived: row.cash_received != null ? Number(row.cash_received) : undefined,
    changeAmount: row.change_amount != null ? Number(row.change_amount) : undefined,
    items: [], // sale_items not fetched here — totals only
  };
}

function fromDbClosure(row: Record<string, unknown>): DailyClosure {
  return {
    id: String(row.id),
    date: String(row.date),
    totalSales: Number(row.total_sales),
    totalCash: Number(row.total_cash),
    totalLankaqr: Number(row.total_lankaqr),
    totalCard: Number(row.total_card),
    physicalCash: row.physical_cash ? Number(row.physical_cash) : undefined,
    variance: row.variance ? Number(row.variance) : undefined,
    isClosed: Boolean(row.is_closed),
    closedAt: row.closed_at ? String(row.closed_at) : undefined,
  };
}
