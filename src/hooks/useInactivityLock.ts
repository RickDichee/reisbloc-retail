import { useCallback, useEffect, useRef, useState } from 'react'

interface UseInactivityLockOptions {
  enabled: boolean
  userId?: string
  timeoutSeconds?: number
}

const STORAGE_PREFIX = 'pos_inactivity_locked_v2_'

export function useInactivityLock({
  enabled,
  userId,
  timeoutSeconds = 0,
}: UseInactivityLockOptions) {
  const storageKey = userId ? `${STORAGE_PREFIX}${userId}` : null

  const [isLocked, setIsLocked] = useState<boolean>(() => {
    if (!enabled || !storageKey || typeof sessionStorage === 'undefined') return false
    try {
      return sessionStorage.getItem(storageKey) === '1'
    } catch {
      return false
    }
  })

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastActivityRef = useRef<number>(Date.now())

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const lockNow = useCallback(() => {
    if (!enabled) return
    clearTimer()
    setIsLocked(true)
    if (storageKey && typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.setItem(storageKey, '1')
      } catch {
        // Ignore storage errors
      }
    }
  }, [clearTimer, enabled, storageKey])

  const scheduleTimer = useCallback(() => {
    clearTimer()
    if (!enabled || timeoutSeconds <= 0 || isLocked) return
    timerRef.current = setTimeout(() => {
      lockNow()
    }, timeoutSeconds * 1000)
  }, [clearTimer, enabled, isLocked, lockNow, timeoutSeconds])

  const unlock = useCallback(() => {
    setIsLocked(false)
    if (storageKey && typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.removeItem(storageKey)
      } catch {
        // Ignore storage errors
      }
    }
    lastActivityRef.current = Date.now()
  }, [storageKey])

  useEffect(() => {
    if (!enabled || timeoutSeconds <= 0 || isLocked) {
      clearTimer()
      return
    }

    scheduleTimer()

    const handleActivity = () => {
      const now = Date.now()
      // Throttle timer resets to at most once every 2 seconds
      if (now - lastActivityRef.current < 2000) return
      lastActivityRef.current = now
      scheduleTimer()
    }

    const events: (keyof WindowEventMap)[] = [
      'mousedown',
      'keydown',
      'touchstart',
      'pointerdown',
    ]

    events.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }))

    return () => {
      clearTimer()
      events.forEach((ev) => window.removeEventListener(ev, handleActivity))
    }
  }, [clearTimer, enabled, isLocked, scheduleTimer, timeoutSeconds])

  return {
    isLocked,
    lockNow,
    unlock,
  }
}
