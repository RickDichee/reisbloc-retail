/**
 * Reisbloc POS - Helpers de conectividad y Modo Offline Manual
 * Permite desconectar voluntariamente el POS cuando el Wi-Fi está inestable
 * (Chrome suele reportar navigator.onLine = true aunque haya pérdida severa de paquetes).
 */

export const MANUAL_OFFLINE_STORAGE_KEY = 'reisbloc_manual_offline_mode'
export const OFFLINE_MODE_EVENT = 'reisbloc-offline-mode-changed'
export const NETWORK_DEGRADED_EVENT = 'reisbloc-network-degraded'

export function isManualOfflineMode(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(MANUAL_OFFLINE_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function setManualOfflineMode(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) {
      window.localStorage.setItem(MANUAL_OFFLINE_STORAGE_KEY, 'true')
    } else {
      window.localStorage.removeItem(MANUAL_OFFLINE_STORAGE_KEY)
    }
    window.dispatchEvent(new CustomEvent(OFFLINE_MODE_EVENT, { detail: { enabled } }))
  } catch {
    // Ignorar errores de almacenamiento (modo incógnito / cuota)
  }
}

export function isEffectivelyOnline(): boolean {
  if (typeof navigator === 'undefined') return true
  return navigator.onLine && !isManualOfflineMode()
}

export function notifyNetworkDegraded(): void {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(new Event(NETWORK_DEGRADED_EVENT))
  } catch {
    // Ignorar
  }
}
