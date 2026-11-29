import { useState, useEffect } from "react";

/**
 * Live online/offline status from browser events.
 * Note: navigator.onLine is only a hint (it can stay true behind a
 * captive portal) — the offline layer also treats failed Supabase
 * calls as "offline" and queues accordingly.
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() => navigator.onLine);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  return online;
}
