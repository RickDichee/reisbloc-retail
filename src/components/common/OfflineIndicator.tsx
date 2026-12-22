import React, { useState, useEffect } from 'react';
import { WifiOff, Wifi, RefreshCw, X } from 'lucide-react';
import { syncService } from '@/services/syncService';
import { offlineStorage } from '@/services/offlineStorage';
import {
  isManualOfflineMode,
  setManualOfflineMode,
  isEffectivelyOnline,
  OFFLINE_MODE_EVENT,
  NETWORK_DEGRADED_EVENT,
} from '@/utils/network';

const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isManualOffline, setIsManualOffline] = useState(isManualOfflineMode());
  const [isNetworkDegraded, setIsNetworkDegraded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    const syncIfOnline = async () => {
      if (!isEffectivelyOnline()) return;
      setIsSyncing(true);
      try {
        await syncService.processQueue();
      } finally {
        setIsSyncing(false);
        updatePendingCount();
      }
    };

    const handleOnline = async () => {
      setIsOnline(true);
      setIsNetworkDegraded(false);
      await syncIfOnline();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setIsDismissed(false);
    };

    const handleManualOfflineChange = async (event: Event) => {
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled ?? isManualOfflineMode();
      setIsManualOffline(enabled);
      setIsDismissed(false);
      if (!enabled) {
        setIsNetworkDegraded(false);
        await syncIfOnline();
      }
    };

    const handleNetworkDegraded = () => {
      setIsNetworkDegraded(true);
      setIsDismissed(false);
    };

    // ⛑️ FIX EGRESS: backoff exponencial para el auto-sync. Antes cada tick de
    // 15s disparaba processQueue() si el conteo pendiente era > 0, y una op en
    // stuck generaba syncs + refetch de catálogo eternos.
    const AUTO_SYNC_BASE_MS = 15 * 1000
    const AUTO_SYNC_MAX_MS = 15 * 60 * 1000
    let autoSyncBackoffMs = AUTO_SYNC_BASE_MS
    let lastAutoSyncAttempt = 0
    let lastSeenPendingCount = -1

    const updatePendingCount = async () => {
      try {
        const pending = await offlineStorage.getPendingSyncOperations();
        setPendingCount(pending.length);

        // Si hay conexión efectiva y tareas pendientes, sincronizar en segundo plano
        // solo si el conteo cambió (op nueva) o si el backoff lo permite.
        if (isEffectivelyOnline() && pending.length > 0 && !(syncService as any).isSyncing) {
          const now = Date.now();
          const countChanged = pending.length !== lastSeenPendingCount;
          if (countChanged || now - lastAutoSyncAttempt >= autoSyncBackoffMs) {
            if (countChanged) {
              // Aparecieron ops nuevas: sync inmediato y reset del backoff
              autoSyncBackoffMs = AUTO_SYNC_BASE_MS;
            } else {
              // Mismas ops que el ciclo anterior (stuck): duplica la espera
              autoSyncBackoffMs = Math.min(AUTO_SYNC_MAX_MS, autoSyncBackoffMs * 2);
            }
            lastAutoSyncAttempt = now;
            lastSeenPendingCount = pending.length;
            syncService.processQueue().catch(() => { /* silencioso */ });
          }
        }
      } catch {
        // Silencioso
      }
    };

    // Auto update count
    const interval = setInterval(updatePendingCount, 15000);
    updatePendingCount();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(OFFLINE_MODE_EVENT, handleManualOfflineChange);
    window.addEventListener(NETWORK_DEGRADED_EVENT, handleNetworkDegraded);

    // Custom event fired by syncService when finished
    const syncListener = () => {
      setIsSyncing(false);
      updatePendingCount();
    };
    window.addEventListener('reisbloc-sync-completed', syncListener);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(OFFLINE_MODE_EVENT, handleManualOfflineChange);
      window.removeEventListener(NETWORK_DEGRADED_EVENT, handleNetworkDegraded);
      window.removeEventListener('reisbloc-sync-completed', syncListener);
      clearInterval(interval);
    };
  }, []);

  const effectivelyOffline = !isOnline || isManualOffline;

  // Si estamos en línea sin degradación y no está sincronizando activamente, o si el usuario lo descartó, NO mostrar nada
  // (El modo offline manual siempre permanece visible para evitar olvidar que está desconectado)
  if ((!effectivelyOffline && !isSyncing && !isNetworkDegraded) || (isDismissed && !isManualOffline)) return null;

  return (
    <div className={`fixed bottom-20 md:bottom-4 right-4 z-[9999] px-3.5 py-2.5 rounded-xl shadow-xl flex items-center gap-3 transition-all duration-300 border ${
      effectivelyOffline || isNetworkDegraded
        ? 'bg-amber-950/95 text-amber-200 border-amber-500/40 backdrop-blur-md'
        : 'bg-slate-900/95 text-teal-300 border-teal-500/40 backdrop-blur-md'
    }`}>
      {isSyncing ? (
        <RefreshCw size={16} className="animate-spin text-teal-400 shrink-0" />
      ) : (
        <WifiOff size={16} className="text-amber-400 shrink-0" />
      )}

      <div className="flex flex-col min-w-0 pr-1">
        <span className="font-bold text-xs leading-tight">
          {isSyncing
            ? 'Sincronizando con la nube...'
            : isManualOffline
              ? 'Modo Offline Manual'
              : !isOnline
                ? 'Modo Sin Conexión'
                : 'Internet lento detectado'}
        </span>
        {effectivelyOffline && pendingCount > 0 && (
          <span className="text-[10px] text-amber-300/80 leading-tight mt-0.5 font-medium">
            {pendingCount} operación{pendingCount > 1 ? 'es' : ''} pendiente{pendingCount > 1 ? 's' : ''}
          </span>
        )}
        {!effectivelyOffline && isNetworkDegraded && (
          <span className="text-[10px] text-amber-300/80 leading-tight mt-0.5 font-medium">
            Usando catálogo local en caché
          </span>
        )}
      </div>

      {isManualOffline ? (
        <button
          type="button"
          onClick={() => setManualOfflineMode(false)}
          className="px-2 py-1 text-[11px] font-semibold text-amber-950 bg-amber-300 hover:bg-amber-200 rounded-lg transition-colors shrink-0 flex items-center gap-1"
        >
          <Wifi size={12} />
          Reconectar
        </button>
      ) : isNetworkDegraded && !isSyncing ? (
        <button
          type="button"
          onClick={() => setManualOfflineMode(true)}
          className="px-2 py-1 text-[11px] font-semibold text-amber-950 bg-amber-300 hover:bg-amber-200 rounded-lg transition-colors shrink-0"
        >
          Trabajar offline
        </button>
      ) : null}

      {!isManualOffline && (
        <button
          type="button"
          onClick={() => setIsDismissed(true)}
          className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors shrink-0 ml-0.5"
          aria-label="Cerrar aviso"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
};

export default OfflineIndicator;
