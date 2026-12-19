'use client'

import Link from 'next/link'
import type { CSSProperties } from 'react'
import { RiskScore, formatDateTime } from '@/components/ui'
import { SCOPE_LABELS } from '@/lib/constants'

export interface ScrollIntelItem {
  id: string
  title: string
  brief?: string | null
  tags?: string[]
  platform?: string
  publishTime?: string | Date
  riskScore: number
  scope?: string
  country?: string | null
  province?: string | null
  city?: string | null
  district?: string | null
  region?: string | null
  confidence?: number | null
  analysisSummary?: string | null
  impactSummary?: string | null
  actionAdvice?: string | null
  vulnId?: string | null
  cvss?: number | null
}

interface IntelScrollListProps {
  items: ScrollIntelItem[]
  emptyText?: string
  durationSec?: number
  className?: string
}

const FUZZY_LOCATION = new Set(['多国', '全球', '跨国', '未知', '不详'])

/** 默认展示的所属位置：国家 / 省 / 市 / 区，跳过模糊地名 */
function formatLocation(item: ScrollIntelItem): string {
  const parts: string[] = []
  const country = item.country?.trim()
  if (country && !FUZZY_LOCATION.has(country)) parts.push(country)

  const province = item.province?.trim()
  if (province && province !== country && !FUZZY_LOCATION.has(province)) parts.push(province)

  const city = item.city?.trim()
  if (city && city !== province && !FUZZY_LOCATION.has(city)) parts.push(city)

  const district = item.district?.trim()
  if (district && !FUZZY_LOCATION.has(district)) parts.push(district)

  if (parts.length === 0) {
    const region = item.region?.trim()
    if (region && !FUZZY_LOCATION.has(region) && region !== country) return region
    if (country === '多国') return '未明确具体国家'
    return '未标注'
  }
  return parts.join(' / ')
}

export function IntelScrollList({
  items,
  emptyText = '暂无情报',
  durationSec = 28,
  className = '',
}: IntelScrollListProps) {
  if (items.length === 0) {
    return <div className="px-3 py-8 text-center text-[12px] leading-relaxed text-ink-soft">{emptyText}</div>
  }

  const loop = items.length >= 4
  const track = loop ? [...items, ...items] : items
  const speed = Math.max(20, Math.min(52, durationSec + items.length * 1.4))

  return (
    <div className={`intel-scroll-viewport ${className}`}>
      <ul
        className={loop ? 'intel-scroll-track flex flex-col gap-2.5' : 'flex flex-col gap-2.5'}
        style={loop ? ({ ['--scroll-duration' as string]: `${speed}s` } as CSSProperties) : undefined}
      >
        {track.map((item, index) => (
          <li
            key={`${item.id}-${index}`}
            className="list-row rounded-lg border border-line/80 bg-panel/40 px-3 py-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/intel/${item.id}`}
                className="min-w-0 flex-1 text-[13px] font-medium leading-snug hover:text-[#7fa8ff]"
              >
                {item.title}
              </Link>
              <RiskScore score={item.riskScore} />
            </div>

            {item.analysisSummary || item.brief ? (
              <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-ink-soft">
                {item.analysisSummary || item.brief}
              </p>
            ) : null}

            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-amber/90">
              影响：
              {item.impactSummary?.trim() ||
                item.actionAdvice?.trim()?.split(/[。；\n]/)[0]?.trim() ||
                '影响范围待确认'}
            </p>

            <p className="mt-1 text-[11px] leading-relaxed text-cyan/85">
              所属位置：{formatLocation(item)}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {item.scope ? (
                <span className="tag border-cyan/30 bg-cyan/10 text-cyan">
                  {SCOPE_LABELS[item.scope] ?? item.scope}
                </span>
              ) : null}
              {(item.tags ?? []).slice(0, 4).map((tag) => (
                <span key={tag} className="tag">
                  {tag}
                </span>
              ))}
              {item.vulnId ? <span className="tag font-mono">{item.vulnId}</span> : null}
              {item.cvss != null ? <span className="tag">CVSS {item.cvss}</span> : null}
              {item.confidence != null ? (
                <span className="tag border-teal/30 text-teal">可信 {item.confidence}</span>
              ) : null}
            </div>

            <div className="mt-1.5 text-[11px] text-ink-dim">
              {item.platform ? <span>{item.platform}</span> : null}
              {item.publishTime ? (
                <span>
                  {item.platform ? ' · ' : ''}
                  {formatDateTime(item.publishTime)}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
