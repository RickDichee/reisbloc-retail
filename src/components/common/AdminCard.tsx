import { ElementType } from 'react'
import { ArrowRight } from 'lucide-react'

interface AdminCardProps {
    title: string
    subtitle: string
    icon: ElementType
    onClick: () => void
    brandColor: string
}

export default function AdminCard({
    title,
    subtitle,
    icon: Icon,
    onClick,
}: AdminCardProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="group relative p-5 sm:p-6 rounded-2xl w-full text-left rb-surface rb-surface-hover flex flex-col justify-between gap-5 overflow-hidden"
        >
            <div className="flex items-start justify-between gap-3 w-full">
                <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border transition-colors"
                    style={{
                        backgroundColor: 'var(--primary-soft)',
                        borderColor: 'var(--primary-soft-border)',
                        color: 'var(--primary)'
                    }}
                >
                    <Icon size={21} strokeWidth={2.1} />
                </div>
                <div
                    className="w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all -translate-x-1 group-hover:translate-x-0"
                    style={{
                        backgroundColor: 'var(--surface-muted)',
                        color: 'var(--text-secondary)'
                    }}
                >
                    <ArrowRight size={16} />
                </div>
            </div>

            <div className="space-y-1">
                <h3
                    className="text-base sm:text-[17px] font-extrabold tracking-tight leading-snug"
                    style={{ color: 'var(--text-main)' }}
                >
                    {title}
                </h3>
                <p
                    className="text-xs font-medium leading-snug"
                    style={{ color: 'var(--text-secondary)' }}
                >
                    {subtitle}
                </p>
            </div>
        </button>
    )
}
