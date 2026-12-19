import Link from 'next/link'
import {
  CULTURE_FACET_LABELS,
  DIMENSION_LABELS,
  ENV_DIMENSION_LABELS,
  LEVEL_LABELS,
  TICKET_STATUS_LABELS,
  WARNING_COLOR_LABELS,
} from '@/lib/constants'

export function Panel({
  title,
  extra,
  children,
  className = '',
  bodyClassName = 'p-4',
}: {
  title?: React.ReactNode
  extra?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={`panel flex min-w-0 flex-col ${className}`}>
      {title ? (
        <div className="panel-title">
          <span>{title}</span>
          {extra ? <span className="text-[12px] font-normal text-ink-soft">{extra}</span> : null}
        </div>
      ) : null}
      <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  )
}

export function Kpi({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: React.ReactNode
  hint?: string
  tone?: 'default' | 'danger' | 'warn' | 'good'
}) {
  const toneClass = {
    default: 'text-ink',
    danger: 'text-danger',
    warn: 'text-amber',
    good: 'text-teal',
  }[tone]

  return (
    <div className="panel px-4 py-3">
      <div className="text-[12px] text-ink-soft">{label}</div>
      <div className={`kpi-value mt-1 ${toneClass}`}>{value}</div>
      {hint ? <div className="mt-1 text-[11px] text-ink-soft/80">{hint}</div> : null}
    </div>
  )
}

const LEVEL_TONE: Record<number, string> = {
  1: 'border-danger/50 bg-danger/15 text-danger',
  2: 'border-orange/50 bg-orange/15 text-orange',
  3: 'border-amber/50 bg-amber/15 text-amber',
  4: 'border-brand/50 bg-brand/15 text-[#7fa8ff]',
}

export function LevelBadge({ level }: { level: number }) {
  return (
    <span className={`tag ${LEVEL_TONE[level] ?? ''}`}>{LEVEL_LABELS[level] ?? `${level}级`}</span>
  )
}

const STATUS_TONE: Record<string, string> = {
  pending_accept: 'border-amber/50 bg-amber/12 text-amber',
  assessing: 'border-cyan/50 bg-cyan/12 text-cyan',
  handling: 'border-brand/50 bg-brand/15 text-[#7fa8ff]',
  awaiting_confirm: 'border-violet/50 bg-violet/12 text-violet',
  returned: 'border-danger/50 bg-danger/12 text-danger',
  reviewing: 'border-teal/50 bg-teal/12 text-teal',
  awaiting_followup: 'border-lime/50 bg-lime/12 text-lime',
  closed: 'border-line bg-panel-2 text-ink-soft',
  voided: 'border-line bg-panel-2 text-ink-soft/60',
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`tag ${STATUS_TONE[status] ?? ''}`}>
      {TICKET_STATUS_LABELS[status] ?? status}
    </span>
  )
}

const WARNING_TONE: Record<string, string> = {
  blue: 'border-brand/50 bg-brand/15 text-[#7fa8ff]',
  yellow: 'border-amber/50 bg-amber/15 text-amber',
  orange: 'border-orange/50 bg-orange/15 text-orange',
  red: 'border-danger/50 bg-danger/15 text-danger',
}

export function WarningBadge({ color }: { color: string }) {
  return (
    <span className={`tag ${WARNING_TONE[color] ?? ''}`}>
      {WARNING_COLOR_LABELS[color] ?? color}
    </span>
  )
}

export function DimensionBadge({ dimension }: { dimension: string }) {
  return <span className="tag">{DIMENSION_LABELS[dimension] ?? dimension}</span>
}

export function EnvBadges({ envDimension }: { envDimension: string[] }) {
  if (envDimension.length === 0) return null
  return (
    <>
      {envDimension.map((key) => (
        <span key={key} className="tag border-violet/40 bg-violet/10 text-violet">
          {ENV_DIMENSION_LABELS[key] ?? key}
        </span>
      ))}
    </>
  )
}

export function CultureBadges({ cultureFacet }: { cultureFacet: string[] }) {
  if (cultureFacet.length === 0) return null
  return (
    <>
      {cultureFacet.map((key) => (
        <span key={key} className="tag border-teal/40 bg-teal/10 text-teal">
          {CULTURE_FACET_LABELS[key] ?? key}
        </span>
      ))}
    </>
  )
}

export function RiskScore({ score }: { score: number }) {
  const tone =
    score >= 80
      ? 'text-danger'
      : score >= 60
        ? 'text-orange'
        : score >= 45
          ? 'text-amber'
          : 'text-ink-soft'
  return <span className={`font-mono text-[12px] tabular-nums ${tone}`}>{score}</span>
}

export function Empty({ text = '暂无数据' }: { text?: string }) {
  return (
    <div className="grid place-items-center rounded-lg border border-dashed border-line px-4 py-10 text-[12px] text-ink-soft">
      {text}
    </div>
  )
}

export function SlaCell({ deadline, closed }: { deadline: Date | null; closed: boolean }) {
  if (!deadline) return <span className="text-ink-soft">—</span>
  if (closed) return <span className="text-ink-soft">已结案</span>

  const diffMinutes = Math.round((deadline.getTime() - Date.now()) / 60000)
  if (diffMinutes < 0) {
    return <span className="text-danger">已超时 {formatMinutes(-diffMinutes)}</span>
  }
  if (diffMinutes < 60) {
    return <span className="text-amber">剩余 {diffMinutes} 分钟</span>
  }
  return <span className="text-ink-soft">剩余 {formatMinutes(diffMinutes)}</span>
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时`
  return `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function TicketLink({ id, ticketNo }: { id: string; ticketNo: string }) {
  return (
    <Link href={`/tickets/${id}`} className="font-mono text-[12px] text-[#7fa8ff] hover:underline">
      {ticketNo}
    </Link>
  )
}

const BAR_COLORS: Record<string, string> = {
  brand: 'linear-gradient(90deg, #22d3ee, #3d7dff)',
  danger: 'linear-gradient(90deg, #fb923c, #f43f5e)',
  teal: 'linear-gradient(90deg, #a3e635, #2dd4bf)',
  violet: 'linear-gradient(90deg, #22d3ee, #a78bfa)',
}

export function Bar({
  value,
  max,
  tone = 'brand',
}: {
  value: number
  max: number
  tone?: keyof typeof BAR_COLORS
}) {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0d1730]">
      <div
        className="h-full rounded-full"
        style={{
          width: `${Math.max(percent, value > 0 ? 3 : 0)}%`,
          background: BAR_COLORS[tone] ?? BAR_COLORS.brand,
        }}
      />
    </div>
  )
}
