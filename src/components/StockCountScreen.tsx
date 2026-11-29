import { useState, useRef, useCallback } from "react";
import toast from "react-hot-toast";
import { Product } from "../types";
import { applyStockCounts } from "../lib/supabase";
import { BarcodeInput } from "./BarcodeInput";

interface StockCountScreenProps {
  onBack: () => void;
}

interface CountEntry {
  product: Product;
  previousQty: number;
  newQty: number;
}

/**
 * Stock Count "walk mode" — dad walks the shelves:
 * scan product → see "Was: X" → type actual count → Enter → scan next.
 * Nothing is written to the DB until "Save All" is pressed.
 * Esc → Stock screen (handled globally in App.tsx).
 */
export function StockCountScreen({ onBack }: StockCountScreenProps) {
  const [selected, setSelected] = useState<Product | null>(null);
  const [newCount, setNewCount] = useState("");
  const [session, setSession] = useState<CountEntry[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const barcodeRef = useRef<HTMLInputElement>(null);
  const countInputRef = useRef<HTMLInputElement>(null);

  const handleProductSelect = useCallback((product: Product) => {
    setSelected(product);
    setNewCount("");
    // Move focus to the count input once it renders
    setTimeout(() => {
      countInputRef.current?.focus();
      countInputRef.current?.select();
    }, 0);
  }, []);

  const handleConfirmCount = useCallback(() => {
    if (!selected) return;

    const trimmed = newCount.trim();
    const n = Number(trimmed);
    if (trimmed === "" || !Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
      toast.error("නිවැරදි සංඛ්‍යාවක් ඇතුළත් කරන්න");
      return;
    }

    setSession((prev) => {
      const entry: CountEntry = {
        product: selected,
        previousQty: selected.stockQty,
        newQty: n,
      };
      // Counting the same product again replaces its earlier entry
      const existingIdx = prev.findIndex((e) => e.product.id === selected.id);
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = entry;
        return copy;
      }
      return [...prev, entry];
    });

    toast.success(`${selected.name} — ${n} සටහන් කරන ලදී`);
    setSelected(null);
    setNewCount("");
    // Back to the barcode input, ready for the next scan
    setTimeout(() => barcodeRef.current?.focus(), 0);
  }, [selected, newCount]);

  const handleRemoveEntry = useCallback((productId: string) => {
    setSession((prev) => prev.filter((e) => e.product.id !== productId));
  }, []);

  const handleClearSession = useCallback(() => {
    setSession([]);
    setSelected(null);
    setNewCount("");
    setTimeout(() => barcodeRef.current?.focus(), 0);
  }, []);

  const handleSaveAll = useCallback(async () => {
    if (session.length === 0 || isSaving) return;

    setIsSaving(true);
    try {
      await applyStockCounts(
        session.map((e) => ({
          productId: e.product.id,
          previousQty: e.previousQty,
          newQty: e.newQty,
        }))
      );
      toast.success(`භාණ්ඩ ${session.length}ක stock යාවත්කාලීන කරන ලදී`);
      setSession([]);
      onBack();
    } catch (err) {
      console.error("Stock count save error:", err);
      toast.error("සුරැකීමේදී දෝෂයක්. නැවත උත්සාහ කරන්න.");
    } finally {
      setIsSaving(false);
    }
  }, [session, isSaving, onBack]);

  return (
    <div className="screen flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Stock ගණන් කිරීම</h1>
          <span className="si-label">Stock Count</span>
        </div>
        <button onClick={onBack} className="btn-primary !min-h-12 !px-4">
          <span>ආපසු</span>
          <span className="si-label">Back (Esc)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
        {/* Left: scan + count */}
        <div className="flex flex-col gap-4">
          <BarcodeInput onProductSelect={handleProductSelect} disabled={isSaving} inputRef={barcodeRef} />

          {selected ? (
            <div className="card p-4 flex flex-col gap-4 border-2 border-black">
              <div>
                <h2 className="text-xl font-bold">{selected.name}</h2>
                <span className="si-label">
                  {selected.category}
                  {selected.barcode ? ` · ${selected.barcode}` : ""}
                </span>
              </div>

              <div className="flex items-center justify-center gap-2 py-2 bg-gray-50 rounded-xl">
                <span className="text-lg text-gray-500">Was:</span>
                <span className="text-4xl font-bold tabular">{selected.stockQty}</span>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">දැන් ඇති ප්‍රමාණය</label>
                <span className="si-label">New Count — then press Enter</span>
                <input
                  ref={countInputRef}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={newCount}
                  onChange={(e) => setNewCount(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleConfirmCount();
                    }
                  }}
                  placeholder="0"
                  className="w-full h-14 px-4 text-3xl font-bold tabular text-center border-2 border-gray-300 rounded-xl
                             focus:border-black focus:ring-2 focus:ring-black"
                />
              </div>

              <button onClick={handleConfirmCount} className="btn-primary !h-14">
                තහවුරු කරන්න
                <span className="si-label !text-white/70">Confirm (Enter)</span>
              </button>
            </div>
          ) : (
            <div className="card flex-1 min-h-[200px] flex flex-col items-center justify-center text-gray-400 gap-2">
              <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
              <p className="text-lg">භාණ්ඩයක් ස්කෑන් කරන්න</p>
              <span className="si-label">Scan a product to start counting</span>
            </div>
          )}
        </div>

        {/* Right: session list */}
        <div className="card flex flex-col min-h-[200px]">
          <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-gray-100">
            <h2 className="text-lg font-bold">මෙම වටයේ වෙනස්කම්</h2>
            {session.length > 0 && (
              <span className="min-w-7 h-7 px-1.5 rounded-full bg-primary text-white text-sm font-bold flex items-center justify-center tabular">
                {session.length}
              </span>
            )}
            <span className="si-label ml-auto">This walk</span>
          </div>

          {session.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-1 py-10">
              <p>තවම කිසිවක් ගණන් කර නැත</p>
              <span className="si-label">Nothing counted yet</span>
            </div>
          ) : (
            <div className="flex-1 overflow-auto">
              <table className="w-full">
                <thead className="sticky top-0 bg-white border-b border-gray-200">
                  <tr className="text-left text-sm text-gray-500">
                    <th className="py-2 px-4">භාණ්ඩය</th>
                    <th className="py-2 px-2 text-center">Was</th>
                    <th className="py-2 px-2 text-center">New</th>
                    <th className="py-2 px-2 text-center">+/−</th>
                    <th className="py-2 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {session.map((entry) => {
                    const diff = entry.newQty - entry.previousQty;
                    return (
                      <tr key={entry.product.id} className="border-b border-gray-100">
                        <td className="py-2 px-4">
                          <div className="font-medium">{entry.product.name}</div>
                        </td>
                        <td className="py-2 px-2 text-center tabular text-gray-500">{entry.previousQty}</td>
                        <td className="py-2 px-2 text-center tabular font-semibold">{entry.newQty}</td>
                        <td
                          className={`py-2 px-2 text-center tabular font-bold ${
                            diff > 0 ? "text-success" : diff < 0 ? "text-danger" : "text-gray-400"
                          }`}
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                        <td className="py-2 px-2">
                          <button
                            onClick={() => handleRemoveEntry(entry.product.id)}
                            className="w-8 h-8 rounded-lg text-danger hover:bg-red-50 flex items-center justify-center"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-3 pt-2">
        <button
          onClick={handleClearSession}
          disabled={session.length === 0 || isSaving}
          className="btn-primary !h-16 flex-col gap-0.5 !bg-gray-200 !text-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-lg font-bold">මකා දමන්න</span>
          <span className="si-label">Clear Session</span>
        </button>
        <button
          onClick={handleSaveAll}
          disabled={session.length === 0 || isSaving}
          className="btn-success !h-16 flex-col gap-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-lg font-bold">{isSaving ? "සුරකිමින්..." : "සියල්ල සුරකින්න"}</span>
          <span className="si-label !text-white/70">
            {session.length > 0 ? `Save All (${session.length})` : "Save All"}
          </span>
        </button>
      </div>
    </div>
  );
}
