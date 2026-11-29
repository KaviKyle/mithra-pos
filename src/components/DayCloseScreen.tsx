import { useState, useEffect, useMemo, useCallback } from "react";
import toast from "react-hot-toast";
import { Product, Sale, DailyClosure } from "../types";
import { getTodaySales, getTodayClosure, getProducts, closeDay } from "../lib/supabase";
import {
  summarizeSales,
  computeVariance,
  needsPinOverride,
  toLocalDateString,
  DAY_CLOSE_HOUR,
} from "../lib/dayClose";

interface DayCloseScreenProps {
  onBack: () => void;
}

/** PIN for closing before 6 PM. Set VITE_DAY_CLOSE_PIN in .env.local to change it. */
const DAY_CLOSE_PIN = import.meta.env.VITE_DAY_CLOSE_PIN || "1234";

/**
 * Day Close screen — dad's end-of-day ritual:
 * see today's totals by payment method, count the physical cash,
 * check the variance, then Close & Print.
 * Before 6 PM a PIN is required (prevents accidental midday closes).
 * Esc → Home (handled globally in App.tsx).
 */
export function DayCloseScreen({ onBack }: DayCloseScreenProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sales, setSales] = useState<Sale[]>([]);
  const [lowStock, setLowStock] = useState<Product[]>([]);
  const [closure, setClosure] = useState<DailyClosure | null>(null);
  const [physicalCash, setPhysicalCash] = useState("");
  const [isClosing, setIsClosing] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pin, setPin] = useState("");

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const [todaySales, products, existingClosure] = await Promise.all([
        getTodaySales(),
        getProducts(),
        getTodayClosure(),
      ]);
      setSales(todaySales);
      setLowStock(products.filter((p) => p.stockQty <= p.reorderLevel));
      setClosure(existingClosure);
      if (existingClosure?.physicalCash != null) {
        setPhysicalCash(String(existingClosure.physicalCash));
      }
    } catch (err) {
      console.error("Day close load error:", err);
      setLoadError(true);
      toast.error("දත්ත ලබාගැනීමේදී දෝෂයක්. නැවත උත්සාහ කරන්න.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => summarizeSales(sales), [sales]);
  const isClosed = closure?.isClosed === true;

  const physical = physicalCash.trim() === "" ? null : Number(physicalCash);
  const physicalValid = physical !== null && Number.isFinite(physical) && physical >= 0;
  const variance = physicalValid ? computeVariance(physical, totals.cash) : null;

  const doClose = useCallback(async () => {
    if (!physicalValid || variance === null) {
      toast.error("ලාච්චුවේ ඇති මුදල ඇතුළත් කරන්න");
      return;
    }
    setIsClosing(true);
    try {
      await closeDay({
        date: toLocalDateString(),
        totalSales: totals.totalSales,
        totalCash: totals.cash,
        totalLankaqr: totals.lankaqr,
        totalCard: totals.card,
        physicalCash: physical,
        variance,
      });
      toast.success("දිනය වසා ඇත");
      await load();
      // Let the closed state render, then print the summary
      setTimeout(() => window.print(), 100);
    } catch (err) {
      console.error("Day close error:", err);
      toast.error("දිනය වැසීමේදී දෝෂයක්. නැවත උත්සාහ කරන්න.");
    } finally {
      setIsClosing(false);
    }
  }, [physicalValid, variance, physical, totals, load]);

  const handleCloseClick = useCallback(() => {
    if (isClosed) {
      window.print();
      return;
    }
    if (needsPinOverride()) {
      setPin("");
      setShowPinModal(true);
      return;
    }
    doClose();
  }, [isClosed, doClose]);

  const handlePinConfirm = useCallback(() => {
    if (pin === DAY_CLOSE_PIN) {
      setShowPinModal(false);
      setPin("");
      doClose();
    } else {
      toast.error("PIN එක වැරදියි");
      setPin("");
    }
  }, [pin, doClose]);

  const today = new Date().toLocaleDateString("si-LK", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  return (
    <>
      {/* ═══ On-screen UI (hidden when printing) ═══ */}
      <div className="screen no-print flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">දින අවසානය</h1>
            <span className="si-label">Day Close · {today}</span>
          </div>
          <button onClick={onBack} className="btn-primary !min-h-12 !px-4">
            <span>ආපසු</span>
            <span className="si-label">Back (Esc)</span>
          </button>
        </div>

        {isLoading ? (
          <div className="card flex-1 min-h-[300px] flex flex-col items-center justify-center gap-3 text-gray-400">
            <div className="w-8 h-8 border-2 border-gray-300 border-t-black rounded-full animate-spin" />
            <p>දත්ත ලබාගනිමින්...</p>
            <span className="si-label">Loading...</span>
          </div>
        ) : loadError ? (
          <div className="card flex-1 min-h-[300px] flex flex-col items-center justify-center gap-3">
            <p className="text-lg text-danger font-medium">දත්ත ලබාගත නොහැකි විය</p>
            <button onClick={load} className="btn-primary !min-h-12">
              නැවත උත්සාහ කරන්න
              <span className="si-label !text-white/70">Retry</span>
            </button>
          </div>
        ) : (
          <>
            {/* Status banners */}
            {isClosed ? (
              <div className="bg-green-50 border border-success/30 rounded-xl p-4 flex items-center gap-3">
                <span className="w-3 h-3 rounded-full bg-success flex-shrink-0" />
                <div>
                  <p className="font-medium text-green-800">අද දිනය දැනටමත් වසා ඇත</p>
                  <span className="si-label !text-green-700">
                    Closed{closure?.closedAt ? ` at ${new Date(closure.closedAt).toLocaleTimeString("si-LK", { hour: "2-digit", minute: "2-digit" })}` : ""} — you can re-print the summary below
                  </span>
                </div>
              </div>
            ) : (
              needsPinOverride() && (
                <div className="bg-warning/10 border border-warning/30 rounded-xl p-4 flex items-center gap-3">
                  <span className="w-3 h-3 rounded-full bg-warning flex-shrink-0" />
                  <div>
                    <p className="font-medium text-amber-800">තවම රාත්‍රී {DAY_CLOSE_HOUR - 12}:00 ට පෙර</p>
                    <span className="si-label !text-amber-700">Before {DAY_CLOSE_HOUR - 12} PM — PIN needed to close early</span>
                  </div>
                </div>
              )
            )}

            {/* Totals */}
            <div className="card p-4">
              <div className="flex items-end justify-between mb-4">
                <div>
                  <span className="text-gray-500">විකුණුම් {totals.salesCount}ක්</span>
                  <span className="si-label">Transactions</span>
                </div>
                <div className="text-right">
                  <div className="text-4xl font-bold tabular">Rs. {totals.totalSales.toLocaleString()}</div>
                  <span className="si-label">මුළු විකුණුම් · Total Sales</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-gray-200 p-3 text-center">
                  <div className="text-xl font-bold tabular">Rs. {totals.cash.toLocaleString()}</div>
                  <span className="si-label">මුදල් · Cash</span>
                </div>
                <div className="rounded-xl border border-lankaqr/40 p-3 text-center">
                  <div className="text-xl font-bold tabular text-lankaqr">Rs. {totals.lankaqr.toLocaleString()}</div>
                  <span className="si-label">LankaQR</span>
                </div>
                <div className="rounded-xl border border-gray-200 p-3 text-center">
                  <div className="text-xl font-bold tabular text-gray-700">Rs. {totals.card.toLocaleString()}</div>
                  <span className="si-label">කාඩ් · Card</span>
                </div>
              </div>
            </div>

            {/* Physical cash count */}
            <div className="card p-4 flex flex-col gap-3">
              <div>
                <label className="block text-sm font-medium">ලාච්චුවේ ඇති මුදල</label>
                <span className="si-label">Physical cash in drawer — count it and type here</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={physicalCash}
                  onChange={(e) => setPhysicalCash(e.target.value)}
                  disabled={isClosed}
                  placeholder="0"
                  className="w-full h-14 px-4 mt-1 text-2xl font-bold tabular text-center border-2 border-gray-300 rounded-xl
                             focus:border-black focus:ring-2 focus:ring-black
                             disabled:bg-gray-100 disabled:text-gray-500"
                />
              </div>

              {variance !== null && (
                <div
                  className={`rounded-xl p-3 text-center ${
                    variance === 0
                      ? "bg-green-50 border border-success/30"
                      : "bg-red-50 border border-danger/30"
                  }`}
                >
                  {variance === 0 ? (
                    <>
                      <div className="text-2xl font-bold text-success">ගැලපේ ✓</div>
                      <span className="si-label !text-green-700">Match — drawer equals cash sales</span>
                    </>
                  ) : (
                    <>
                      <div className="text-2xl font-bold text-danger tabular">
                        නොගැලපේ: {variance > 0 ? "+" : "−"} Rs. {Math.abs(variance).toLocaleString()}
                      </div>
                      <span className="si-label !text-red-700">
                        Mismatch — {variance > 0 ? "over" : "short"} by Rs. {Math.abs(variance).toLocaleString()}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Reorder list */}
            <div className="card">
              <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-gray-100">
                <h2 className="text-lg font-bold">නැවත ඇණවිය යුතු භාණ්ඩ</h2>
                {lowStock.length > 0 && (
                  <span className="min-w-7 h-7 px-1.5 rounded-full bg-warning text-white text-sm font-bold flex items-center justify-center tabular">
                    {lowStock.length}
                  </span>
                )}
                <span className="si-label ml-auto">Reorder list</span>
              </div>
              {lowStock.length === 0 ? (
                <div className="py-8 text-center text-gray-400">
                  <p>සියලුම භාණ්ඩවල stock ප්‍රමාණවත්</p>
                  <span className="si-label">All stock levels healthy</span>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {lowStock.map((p) => (
                    <div key={p.id} className="flex items-center gap-4 px-4 py-2.5">
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{p.name}</div>
                        <span className="si-label">{p.category}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-danger font-bold tabular">{p.stockQty}</span>
                        <span className="text-gray-400 tabular"> / {p.reorderLevel}</span>
                        <span className="si-label">Stock / Reorder</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Close & Print */}
            <button
              onClick={handleCloseClick}
              disabled={isClosing || (!isClosed && !physicalValid)}
              className="btn-success !h-16 flex-col gap-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="text-lg font-bold">
                {isClosing ? "වසමින්..." : isClosed ? "නැවත මුද්‍රණය කරන්න" : "වසා මුද්‍රණය කරන්න"}
              </span>
              <span className="si-label !text-white/70">
                {isClosed ? "Print Again" : "Close & Print Summary"}
              </span>
            </button>
            {!isClosed && !physicalValid && (
              <p className="text-center text-sm text-gray-500 -mt-2">
                වැසීමට පෙර ලාච්චුවේ ඇති මුදල ඇතුළත් කරන්න
              </p>
            )}
          </>
        )}
      </div>

      {/* ═══ PIN modal (before 6 PM override) ═══ */}
      {showPinModal && (
        <div data-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 no-print">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md mx-4 shadow-2xl">
            <h2 className="text-xl font-bold mb-1">කලින් වැසීම — PIN අවශ්‍යයි</h2>
            <span className="si-label mb-4 block">Early close (before {DAY_CLOSE_HOUR - 12} PM) — enter PIN</span>

            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handlePinConfirm();
                }
              }}
              placeholder="PIN"
              autoFocus
              className="w-full h-14 px-4 text-2xl font-bold tabular text-center tracking-widest border-2 border-gray-300 rounded-xl
                         focus:border-black focus:ring-2 focus:ring-black mb-4"
            />

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowPinModal(false);
                  setPin("");
                }}
                className="flex-1 btn-primary !bg-gray-200 !text-gray-800"
              >
                අවලංගු
                <span className="si-label">Cancel</span>
              </button>
              <button onClick={handlePinConfirm} disabled={isClosing} className="flex-1 btn-success">
                {isClosing ? "..." : "තහවුරු කරන්න"}
                <span className="si-label">Confirm</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ Print-only summary (hidden on screen) ═══ */}
      <div className="print-only">
        <div className="print-receipt">
          <h1>මිත්‍ර POS — දින අවසාන සාරාංශය</h1>
          <p className="print-center">Day Close Summary</p>
          <p className="print-center">{today}</p>
          <p className="print-center">
            {isClosed && closure?.closedAt
              ? `Closed: ${new Date(closure.closedAt).toLocaleString("si-LK")}`
              : `Printed: ${new Date().toLocaleString("si-LK")}`}
          </p>
          <hr />
          <table>
            <tbody>
              <tr>
                <td>විකුණුම් ගණන (Transactions)</td>
                <td>{totals.salesCount}</td>
              </tr>
              <tr className="print-total">
                <td>මුළු විකුණුම් (Total)</td>
                <td>Rs. {totals.totalSales.toLocaleString()}</td>
              </tr>
              <tr>
                <td>මුදල් (Cash)</td>
                <td>Rs. {totals.cash.toLocaleString()}</td>
              </tr>
              <tr>
                <td>LankaQR</td>
                <td>Rs. {totals.lankaqr.toLocaleString()}</td>
              </tr>
              <tr>
                <td>කාඩ් (Card)</td>
                <td>Rs. {totals.card.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>
          <hr />
          <table>
            <tbody>
              <tr>
                <td>ලාච්චුවේ මුදල (Drawer)</td>
                <td>Rs. {(physicalValid ? physical : 0).toLocaleString()}</td>
              </tr>
              <tr className="print-total">
                <td>වෙනස (Variance)</td>
                <td>
                  {variance !== null
                    ? `${variance > 0 ? "+" : variance < 0 ? "−" : ""} Rs. ${Math.abs(variance).toLocaleString()}${variance === 0 ? " ✓" : ""}`
                    : "—"}
                </td>
              </tr>
            </tbody>
          </table>
          {lowStock.length > 0 && (
            <>
              <hr />
              <p className="print-center">නැවත ඇණවිය යුතු (Reorder)</p>
              <table>
                <tbody>
                  {lowStock.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>
                        {p.stockQty} / {p.reorderLevel}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <hr />
          <p className="print-center">— මිත්‍ර POS —</p>
        </div>
      </div>
    </>
  );
}
