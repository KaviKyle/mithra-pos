interface OfflineBannerProps {
  online: boolean;
  queuedCount: number;
}

/**
 * Offline status banner — always visible when there's something dad
 * should know about, invisible otherwise. He never has to act on it.
 *
 *   Offline  → yellow: "sales will sync when online"
 *   Online + pending queue → yellow: "syncing N sales..."
 *   Online + empty queue → hidden (green sync confirmation comes as a toast)
 */
export function OfflineBanner({ online, queuedCount }: OfflineBannerProps) {
  if (online && queuedCount === 0) return null;

  return (
    <div className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)]">
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-warning text-white shadow-lg">
        <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse flex-shrink-0" />
        {!online ? (
          <span className="text-sm font-medium whitespace-nowrap">
            Offline — විකුණුම් online වූ විට sync වේ
            {queuedCount > 0 && ` (${queuedCount})`}
          </span>
        ) : (
          <span className="text-sm font-medium whitespace-nowrap">
            Sync වෙමින්... {queuedCount} විකුණුම්
          </span>
        )}
      </div>
    </div>
  );
}
