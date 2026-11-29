import { useState, useEffect, useMemo, useCallback } from "react";
import toast from "react-hot-toast";
import { Product, Screen } from "../types";
import { getProductsOfflineFirst } from "../lib/offline";

type CategoryFilter = "all" | Product["category"];

interface StockScreenProps {
  onNavigate: (screen: Screen) => void;
  onBack: () => void;
}

const CATEGORY_LABELS: Record<Product["category"], { si: string; en: string }> = {
  grocery: { si: "සිල්ලර", en: "Grocery" },
  hardware: { si: "හාඩ්වෙයාර්", en: "Hardware" },
  clothing: { si: "ඇඳුම්", en: "Clothing" },
};

const CATEGORY_TABS: { key: CategoryFilter; si: string; en: string }[] = [
  { key: "all", si: "සියල්ල", en: "All" },
  { key: "grocery", si: "සිල්ලර", en: "Grocery" },
  { key: "hardware", si: "හාඩ්වෙයාර්", en: "Hardware" },
  { key: "clothing", si: "ඇඳුම්", en: "Clothing" },
];

function isLowStock(p: Product): boolean {
  return p.stockQty <= p.reorderLevel;
}

/**
 * Stock Screen — read-only product list.
 * Fetches all products once, filters client-side (fast enough for a single shop).
 * Low stock items pinned at top in red. Esc → Home (handled globally in App.tsx).
 */
export function StockScreen({ onNavigate, onBack }: StockScreenProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const data = await getProductsOfflineFirst();
      setProducts(data);
    } catch (err) {
      console.error("Failed to load products:", err);
      setLoadError(true);
      toast.error("Stock ලබාගැනීමේදී දෝෂයක්. නැවත උත්සාහ කරන්න.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Client-side filter: search text + category tab
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (q === "") return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode !== null && p.barcode.includes(q))
      );
    });
  }, [products, query, category]);

  const lowStock = useMemo(
    () => filtered.filter(isLowStock).sort((a, b) => a.name.localeCompare(b.name)),
    [filtered]
  );

  const allStock = useMemo(
    () => [...filtered].sort((a, b) => a.name.localeCompare(b.name)),
    [filtered]
  );

  const lowStockTotal = useMemo(() => products.filter(isLowStock).length, [products]);

  return (
    <div className="screen flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">තොගය</h1>
          <span className="si-label">Stock</span>
        </div>
        <button onClick={onBack} className="btn-primary !min-h-12 !px-4">
          <span>ආපසු</span>
          <span className="si-label">Back (Esc)</span>
        </button>
      </div>

      {/* Search */}
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="භාණ්ඩයක් සොයන්න... (නම හෝ බාර්කෝඩ්)"
        className="w-full h-14 px-4 text-lg border-2 border-gray-300 rounded-xl
                   focus:border-black focus:ring-2 focus:ring-black focus:ring-offset-2"
      />

      {/* Category tabs */}
      <div className="grid grid-cols-4 gap-2">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setCategory(tab.key)}
            className={`min-h-[56px] rounded-xl font-medium border-2 active:scale-[0.98] transition-transform duration-75
              ${
                category === tab.key
                  ? "bg-primary text-white border-primary"
                  : "bg-white text-gray-700 border-gray-300"
              }`}
          >
            <span>{tab.si}</span>
            <span className={`si-label ${category === tab.key ? "!text-white/70" : ""}`}>{tab.en}</span>
          </button>
        ))}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="card flex-1 min-h-[300px] flex flex-col items-center justify-center gap-3 text-gray-400">
          <div className="w-8 h-8 border-2 border-gray-300 border-t-black rounded-full animate-spin" />
          <p>Stock ලබාගනිමින්...</p>
          <span className="si-label">Loading stock...</span>
        </div>
      ) : loadError ? (
        <div className="card flex-1 min-h-[300px] flex flex-col items-center justify-center gap-3">
          <p className="text-lg text-danger font-medium">Stock ලබාගත නොහැකි විය</p>
          <span className="si-label">Could not load stock</span>
          <button onClick={loadProducts} className="btn-primary !min-h-12">
            නැවත උත්සාහ කරන්න
            <span className="si-label !text-white/70">Retry</span>
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-4 min-h-0">
          {/* Low Stock Section */}
          {lowStock.length > 0 && (
            <div className="card border-danger/40">
              <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-red-100">
                <h2 className="text-lg font-bold text-danger">Stock අඩු භාණ්ඩ</h2>
                <span className="min-w-7 h-7 px-1.5 rounded-full bg-danger text-white text-sm font-bold flex items-center justify-center tabular">
                  {lowStock.length}
                </span>
                <span className="si-label ml-auto">Low Stock{category === "all" && query === "" ? ` · total ${lowStockTotal}` : ""}</span>
              </div>
              <div className="divide-y divide-gray-100">
                {lowStock.map((p) => (
                  <ProductRow key={p.id} product={p} />
                ))}
              </div>
            </div>
          )}

          {/* All Stock */}
          <div className="card flex-1">
            <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-gray-100">
              <h2 className="text-lg font-bold">සියලුම භාණ්ඩ</h2>
              <span className="si-label ml-auto">All Stock · {allStock.length}</span>
            </div>
            {allStock.length === 0 ? (
              <div className="py-12 text-center text-gray-400">
                <p className="text-lg">භාණ්ඩ හමු වූයේ නැත</p>
                <span className="si-label">No products found</span>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {allStock.map((p) => (
                  <ProductRow key={p.id} product={p} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-3 pt-2">
        <button onClick={() => onNavigate("stockCount")} className="btn-primary !h-16 flex-col gap-0.5">
          <span className="text-lg font-bold">Stock ගණන් කරන්න</span>
          <span className="si-label !text-white/70">Stock Count</span>
        </button>
        <button onClick={() => onNavigate("addProduct")} className="btn-success !h-16 flex-col gap-0.5">
          <span className="text-lg font-bold">අලුත් භාණ්ඩයක්</span>
          <span className="si-label !text-white/70">Add Product</span>
        </button>
      </div>
    </div>
  );
}

function ProductRow({ product }: { product: Product }) {
  const low = isLowStock(product);
  const cat = CATEGORY_LABELS[product.category];

  return (
    <div
      className={`flex items-center gap-4 px-4 py-3 ${
        low ? "bg-red-50/60 border-l-4 border-danger" : ""
      }`}
    >
      <div className="flex-1 min-w-0">
        <div className="font-medium text-gray-900 truncate">{product.name}</div>
        <span className="si-label">
          {cat.si} · {cat.en}
          {product.barcode ? ` · ${product.barcode}` : ""}
        </span>
      </div>

      <div className="text-right w-28">
        <div className="font-semibold tabular">Rs. {product.sellPrice.toLocaleString()}</div>
        <span className="si-label">මිල · Price</span>
      </div>

      <div className="text-right w-20">
        <div className={`text-xl font-bold tabular ${low ? "text-danger" : "text-gray-900"}`}>
          {product.stockQty}
        </div>
        <span className="si-label">Stock</span>
      </div>

      <div className="text-right w-20 hidden sm:block">
        <div className="tabular text-gray-600">{product.reorderLevel}</div>
        <span className="si-label">Reorder</span>
      </div>
    </div>
  );
}
