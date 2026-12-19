type Level = 'info' | 'warn' | 'error'

const tag: Record<Level, string> = {
  info: 'LOG',
  warn: 'WARN',
  error: 'ERROR',
}

const icon: Record<Level, string> = {
  info: '🔎',
  warn: '⚠️',
  error: '❌',
}

const SENSITIVE_KEY_RE =
  /^(pin|password|passcode|token|access_?token|refresh_?token|secret|api_?key|authorization|email|phone|telefono|curp|rfc|clabe|card_?number|service_?role)$/i

const JWT_RE = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._-]+/gi

function sanitizeString(input: string): string {
  return input
    .replace(BEARER_RE, 'Bearer [REDACTED]')
    .replace(JWT_RE, '[JWT_REDACTED]')
}

export function sanitizeLogValue(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return sanitizeString(value)
  if (typeof value !== 'object') return value

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeString(value.message),
      ...(import.meta.env.PROD ? {} : { stack: value.stack }),
    }
  }

  if (depth >= 4) return '[Truncated]'
  if (seen.has(value)) return '[Circular]'
  seen.add(value)

  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeLogValue(item, seen, depth + 1))
  }

  const out: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = '[REDACTED]'
    } else {
      out[key] = sanitizeLogValue(val, seen, depth + 1)
    }
  }
  return out
}

function isProdDebugEnabled(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return (window as any).__REISBLOC_DEBUG__ === true || localStorage.getItem('reisbloc_debug_logs') === '1'
  } catch {
    return false
  }
}

function format(level: Level, scope: string, message: string) {
  return `${tag[level]}${icon[level]} [${scope}] ${sanitizeString(message)}`
}

export const logger = {
  info(scope: string, message: string, ...args: unknown[]) {
    if (import.meta.env.PROD && !isProdDebugEnabled()) return
    const safeArgs = import.meta.env.PROD ? args.map((a) => sanitizeLogValue(a)) : args
    // eslint-disable-next-line no-console
    console.log(format('info', scope, message), ...safeArgs)
  },
  warn(scope: string, message: string, ...args: unknown[]) {
    const safeArgs = import.meta.env.PROD ? args.map((a) => sanitizeLogValue(a)) : args
    // eslint-disable-next-line no-console
    console.warn(format('warn', scope, message), ...safeArgs)
  },
  error(scope: string, message: string, ...args: unknown[]) {
    const safeArgs = import.meta.env.PROD ? args.map((a) => sanitizeLogValue(a)) : args
    // eslint-disable-next-line no-console
    console.error(format('error', scope, message), ...safeArgs)
  },
}

/**
 * Silences verbose console.log/debug/info in production builds unless explicitly
 * opted-in via localStorage('reisbloc_debug_logs') === '1'.
 */
export function installProductionConsoleGuard(): void {
  if (!import.meta.env.PROD || typeof window === 'undefined' || isProdDebugEnabled()) {
    return
  }
  const noop = () => {}
  // eslint-disable-next-line no-console
  console.log = noop
  // eslint-disable-next-line no-console
  console.debug = noop
  // eslint-disable-next-line no-console
  console.info = noop
}

export default logger
