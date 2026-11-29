import { useState, useEffect, useRef, useCallback } from "react";
import { Toaster, toast } from "react-hot-toast";
import { HomeScreen } from "./components/HomeScreen";
import { SellScreen } from "./components/SellScreen";
import { StockScreen } from "./components/StockScreen";
import { StockCountScreen } from "./components/StockCountScreen";
import { AddProductScreen } from "./components/AddProductScreen";
import { DayCloseScreen } from "./components/DayCloseScreen";
import { OfflineBanner } from "./components/OfflineBanner";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { getTodaySalesCount } from "./lib/supabase";
import {
  getProductsOfflineFirst,
  getQueuedSalesCount,
  syncQueuedSales,
} from "./lib/offline";
import { Screen } from "./types";

/**
 * App Router — simple screen switcher.
 * No React Router needed — this is a single-screen kiosk app.
 * Keyboard shortcuts are global and work from any screen.
 */
export default function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [todaySalesCount, setTodaySalesCount] = useState(0);
  const [hasReorderItems, setHasReorderItems] = useState(false);

  const online = useOnlineStatus();
  const [queuedCount, setQueuedCount] = useState(0);
  const wasOnlineRef = useRef(online);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Escape works everywhere (even with an input focused) — but never
      // while a modal is open, so it can't discard e.g. the cash modal.
      if (e.key === "Escape") {
        if (document.querySelector('[data-modal="true"]')) return;
        if (screen !== "home") {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
          // Stock sub-screens go back to Stock; everything else goes Home
          setScreen(screen === "stockCount" || screen === "addProduct" ? "stock" : "home");
        }
        return;
      }

      // F-keys: don't intercept while typing in an input
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

      switch (e.key) {
        case "F1":
          e.preventDefault();
          setScreen("sell");
          break;
        case "F2":
          e.preventDefault();
          setScreen("stock");
          break;
        case "F6":
          e.preventDefault();
          setScreen("dayClose");
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [screen]);

  // Home screen stats — refresh every time dad lands back on Home.
  // Uses the offline-first product list, which also warms the IndexedDB
  // cache the Sell screen needs when the internet drops.
  useEffect(() => {
    if (screen !== "home") return;
    let cancelled = false;

    (async () => {
      try {
        const [count, products] = await Promise.all([
          getTodaySalesCount(),
          getProductsOfflineFirst(),
        ]);
        if (cancelled) return;
        setTodaySalesCount(count);
        setHasReorderItems(products.some((p) => p.stockQty <= p.reorderLevel));
      } catch (err) {
        console.error("Failed to load home stats:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [screen]);

  // Keep the queued-sales count fresh for the offline banner
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const count = await getQueuedSalesCount();
        if (!cancelled) setQueuedCount(count);
      } catch (err) {
        console.error("Failed to read sales queue:", err);
      }
    };

    refresh();
    const interval = setInterval(refresh, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Auto-sync the moment the connection returns. Silent by design —
  // a green toast is the only confirmation dad ever sees.
  useEffect(() => {
    const cameBack = online && !wasOnlineRef.current;
    wasOnlineRef.current = online;
    if (!cameBack) return;

    let cancelled = false;
    (async () => {
      try {
        const synced = await syncQueuedSales();
        if (cancelled) return;
        if (synced > 0) {
          toast.success(`විකුණුම් ${synced}ක් sync කරන ලදී`);
        }
        setQueuedCount(await getQueuedSalesCount());
      } catch (err) {
        console.error("Auto-sync failed:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [online]);

  const navigateTo = useCallback((s: Screen) => setScreen(s), []);
  const goHome = useCallback(() => setScreen("home"), []);
  const goStock = useCallback(() => setScreen("stock"), []);

  return (
    <div className="min-h-screen bg-gray-50">
      <Toaster
        position="top-center"
        containerClassName="no-print"
        toastOptions={{
          duration: 2000,
          style: {
            fontSize: "16px",
            padding: "12px 20px",
            borderRadius: "12px",
          },
        }}
      />

      {screen === "home" && (
        <HomeScreen
          onNavigate={navigateTo}
          todaySalesCount={todaySalesCount}
          hasReorderItems={hasReorderItems}
        />
      )}

      {screen === "sell" && <SellScreen onBack={goHome} />}

      {screen === "stock" && <StockScreen onNavigate={navigateTo} onBack={goHome} />}

      {screen === "stockCount" && <StockCountScreen onBack={goStock} />}

      {screen === "addProduct" && <AddProductScreen onBack={goStock} />}

      {screen === "dayClose" && <DayCloseScreen onBack={goHome} />}

      <OfflineBanner online={online} queuedCount={queuedCount} />
    </div>
  );
}
