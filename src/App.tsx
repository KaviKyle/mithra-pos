import { useState, useEffect, useCallback } from "react";
import { Toaster } from "react-hot-toast";
import { HomeScreen } from "./components/HomeScreen";
import { SellScreen } from "./components/SellScreen";
import { StockScreen } from "./components/StockScreen";
import { StockCountScreen } from "./components/StockCountScreen";
import { AddProductScreen } from "./components/AddProductScreen";
import { Screen } from "./types";

/**
 * App Router — simple screen switcher.
 * No React Router needed — this is a single-screen kiosk app.
 * Keyboard shortcuts are global and work from any screen.
 */
export default function App() {
  const [screen, setScreen] = useState<Screen>("home");
  // Day 3 will wire these to live data (today's sales count, reorder banner)
  const [todaySalesCount] = useState(0);
  const [hasReorderItems] = useState(false);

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

  const navigateTo = useCallback((s: Screen) => setScreen(s), []);
  const goHome = useCallback(() => setScreen("home"), []);
  const goStock = useCallback(() => setScreen("stock"), []);

  return (
    <div className="min-h-screen bg-gray-50">
      <Toaster
        position="top-center"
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

      {screen === "dayClose" && (
        <div className="screen flex flex-col items-center justify-center gap-4">
          <h1 className="text-2xl font-bold">Day Close</h1>
          <p className="text-gray-500">මෙම screen තවම නිර්මාණය කර නැත.</p>
          <button onClick={goHome} className="btn-primary">ආපසු</button>
        </div>
      )}
    </div>
  );
}
