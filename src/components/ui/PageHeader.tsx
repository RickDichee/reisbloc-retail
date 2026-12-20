import React from 'react'
import { LucideIcon } from 'lucide-react'

interface PageHeaderProps {
  title: string
  subtitle?: string
  icon?: LucideIcon
  badge?: string
  actions?: React.ReactNode
  className?: string
}

/**
 * Modular, light-surface header shared across all operational views.
 * Automatically adapts to every tenant via CSS custom properties.
 */
export function PageHeader({
  title,
  subtitle,
  icon: Icon,
  badge,
  actions,
  className = ''
}: PageHeaderProps) {
  return (
    <header
      className={`rb-surface rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 ${className}`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        {Icon && (
          <div
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 border transition-colors"
            style={{
              backgroundColor: 'var(--primary-soft)',
              borderColor: 'var(--primary-soft-border)',
              color: 'var(--primary)'
            }}
          >
            <Icon size={20} strokeWidth={2.2} />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1
              className="text-lg sm:text-xl font-extrabold tracking-tight leading-tight truncate"
              style={{ color: 'var(--text-main)' }}
            >
              {title}
            </h1>
            {badge && (
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--primary-soft)',
                  borderColor: 'var(--primary-soft-border)',
                  color: 'var(--primary)'
                }}
              >
                {badge}
              </span>
            )}
          </div>
          {subtitle && (
            <p
              className="text-xs sm:text-[13px] font-medium mt-0.5 leading-snug"
              style={{ color: 'var(--text-secondary)' }}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
          {actions}
        </div>
      )}
    </header>
  )
}

export default PageHeader
