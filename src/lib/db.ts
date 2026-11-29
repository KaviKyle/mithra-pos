import Dexie, { Table } from "dexie";
import { Product, PaymentMethod } from "../types";

/**
 * IndexedDB (via Dexie) — the offline heart of Mithra POS.
 *
 * Two stores:
 *   products   — local copy of the product catalog so the Sell screen
 *                works without internet (barcode/name lookup).
 *   salesQueue — sales recorded while offline, pushed to Supabase
 *                automatically when the connection returns.
 */

export interface QueuedSaleItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface QueuedSale {
  id?: number; // auto-increment local id, assigned by Dexie
  total: number;
  paymentMethod: PaymentMethod;
  cashReceived?: number;
  changeAmount?: number;
  items: QueuedSaleItem[];
  createdAt: string; // ISO timestamp of when dad actually made the sale
}

export class MithraDB extends Dexie {
  products!: Table<Product, string>;
  salesQueue!: Table<QueuedSale, number>;

  constructor() {
    super("mithra-pos");
    this.version(1).stores({
      // Index barcode + name for fast offline lookups
      products: "id, barcode, name",
      // Only need auto-increment id; order is the sync order (FIFO)
      salesQueue: "++id",
    });
  }
}

export const db = new MithraDB();
