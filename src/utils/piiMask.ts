/**
 * Utilidades de enmascaramiento de datos personales (PII) y anonimización contable.
 * Cumplimiento base ISO/IEC 27701 (Privacidad) & Derechos ARCO / Derecho al Olvido.
 */

export function maskPhone(phone?: string | null): string {
  if (!phone) return ''
  const raw = String(phone).trim()
  if (!raw) return ''
  const digits = raw.replace(/\D/g, '')
  if (digits.length <= 4) return '••••'
  const last4 = digits.slice(-4)
  const maskedLen = Math.max(4, digits.length - 4)
  return `${'•'.repeat(maskedLen)}${last4}`
}

export function maskEmail(email?: string | null): string {
  if (!email) return ''
  const raw = String(email).trim()
  const atIndex = raw.indexOf('@')
  if (atIndex <= 0) return '••••'
  const local = raw.slice(0, atIndex)
  const domain = raw.slice(atIndex + 1)
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2)
  return `${visible}***@${domain}`
}

export function maskTaxId(taxId?: string | null): string {
  if (!taxId) return ''
  const raw = String(taxId).trim()
  if (raw.length <= 3) return '•••'
  return `${'•'.repeat(Math.max(4, raw.length - 3))}${raw.slice(-3)}`
}

export function maskAddress(address?: string | null): string {
  if (!address || !String(address).trim()) return ''
  return '•••••••• (dirección protegida)'
}

/**
 * Construye el payload de anonimización contable para la tabla `public.clients`.
 * Preserva integridad referencial y métricas históricas (`total_spent`, `current_balance`, `created_at`)
 * mientras elimina irreversiblemente los datos identificables (PII).
 */
export function buildAnonymizedClientPayload(deletedBy?: string) {
  const now = new Date().toISOString()
  return {
    name: 'Cliente Anonimizado (ARCO)',
    phone: null,
    email: null,
    tax_id: null,
    address: null,
    notes: `Datos personales anonimizados por derecho al olvido (${now.slice(0, 10)})`,
    deleted_at: now,
    deleted_by: deletedBy || null,
    updated_at: now,
  }
}
