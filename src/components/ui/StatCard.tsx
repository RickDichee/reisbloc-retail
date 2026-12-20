import React from 'react'
import { LucideIcon } from 'lucide-react'

type StatTone = 'default' | 'primary' | 'success' | 'warning' | 'danger'

interface StatCardProps {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  icon?: LucideIcon
  tone?: StatTone
  className?: string
}

const TONE_STYLES: Record<StatTone, { bg: string; color: string; border: string }> = {
  default: {
    bg: 'var(--surface-muted)',
    color: 'var(--text-secondary)',
    border: 'var(--border-light)'
  },
  primary: {
    bg: 'var(--primary-soft)',
    color: 'var(--primary)',
    border: 'var(--primary-soft-border)'
  },
  success: {
    bg: 'rgba(16, 185, 129, 0.1)',
    color: '#047857',
    border: 'rgba(16, 185, 129, 0.22)'
  },
  warning: {
    bg: 'rgba(245, 158, 11, 0.11)',
    color: '#B45309',
    border: 'rgba(245, 158, 11, 0.25)'
  },
  danger: {
    bg: 'rgba(225, 29, 72, 0.09)',
    color: '#BE123C',
    border: 'rgba(225, 29, 72, 0.22)'
  }
}

/**
 * Clean, lightweight KPI card with tabular numerals and tenant-aware tokens.
 */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
  className = ''
}: StatCardProps) {
  const iconStyle = TONE_STYLES[tone]

  return (
    <div
      className={`rb-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className="text-xs font-semibold leading-snug"
          style={{ color: 'var(--text-secondary)' }}
        >
          {label}
        </span>
        {Icon && (
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: iconStyle.bg,
              color: iconStyle.color,
              borderColor: iconStyle.border
            }}
          >
            <Icon size={16} strokeWidth={2.2} />
          </div>
        )}
      </div>

      <div>
        <div
          className="text-2xl sm:text-[26px] font-extrabold tracking-tight tabular-nums leading-none"
          style={{ color: 'var(--text-main)' }}
        >
          {value}
        </div>
        {hint && (
          <div
            className="text-xs font-medium mt-1.5 leading-snug"
            style={{ color: 'var(--text-secondary)' }}
          >
            {hint}
          </div>
        )}
      </div>
    </div>
  )
}

export default StatCard
