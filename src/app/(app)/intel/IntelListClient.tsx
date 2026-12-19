'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import {
  CULTURE_FACET_LABELS,
  DATA_CHANNEL_LABELS,
  DIMENSION_LABELS,
  DOMAIN_HINT_LABELS,
  EVENT_NATURE_LABELS,
  INTEL_STATUS_LABELS,
  SCOPE_LABELS,
} from '@/lib/constants'
import { normalizeCountryLabel } from '@/lib/geo'
import { asStringArray } from '@/lib/json-utils'
import { IntelExportDialog } from '@/components/IntelExportDialog'
import { DimensionBadge, Empty, EnvBadges, Panel, RiskScore, formatDateTime } from '@/components/ui'

interface IntelRow {
  id: string
  title: string
  translatedZh: string | null
  summary: string | null
  content: string | null
  sourceUrl: string
  materialLinks: unknown
  sourcePlatform: string
  publishTime: string
  crawlTime: string
  language: string
  dimension: string
  envDimension: unknown
  cultureFacet: unknown
  tags: unknown
  scope: string
  country: string | null
  province: string | null
  city: string | null
  district: string | null
  region: string | null
  orgs: unknown
  riskScore: number
  confidence: number | null
  sourceTier: string | null
  eventNature: string | null
  analysisSummary: string | null
  analysisReason: string | null
  impactSummary: string | null
  actionAdvice: string | null
  keyEvidence: unknown
  dataChannel: string
  status: string
  vulnId: string | null
  cvss: number | null
}

type ColumnKey =
  | 'title'
  | 'titleOriginal'
  | 'summary'
  | 'content'
  | 'sourcePlatform'
  | 'sourceUrl'
  | 'materialLinks'
  | 'dimension'
  | 'envDimension'
  | 'cultureFacet'
  | 'tags'
  | 'scope'
  | 'country'
  | 'province'
  | 'city'
  | 'district'
  | 'region'
  | 'orgs'
  | 'riskScore'
  | 'confidence'
  | 'sourceTier'
  | 'eventNature'
  | 'analysisSummary'
  | 'analysisReason'
  | 'impactSummary'
  | 'actionAdvice'
  | 'keyEvidence'
  | 'status'
  | 'language'
  | 'dataChannel'
  | 'vulnId'
  | 'cvss'
  | 'publishTime'
  | 'crawlTime'

interface ColumnDef {
  key: ColumnKey
  label: string
  defaultOn: boolean
}

const COLUMNS: ColumnDef[] = [
  { key: 'title', label: '中文标题', defaultOn: true },
  { key: 'titleOriginal', label: '原标题', defaultOn: false },
  { key: 'summary', label: '摘要/解读', defaultOn: false },
  { key: 'content', label: '正文(中文)', defaultOn: false },
  { key: 'sourcePlatform', label: '来源', defaultOn: true },
  { key: 'sourceUrl', label: '材料链接', defaultOn: true },
  { key: 'materialLinks', label: '材料链接列表', defaultOn: false },
  { key: 'dimension', label: '主题五维', defaultOn: true },
  { key: 'envDimension', label: '环境四维', defaultOn: true },
  { key: 'cultureFacet', label: '文化子标签', defaultOn: false },
  { key: 'tags', label: '标签', defaultOn: true },
  { key: 'scope', label: '范围', defaultOn: true },
  { key: 'country', label: '提及国家', defaultOn: true },
  { key: 'province', label: '提及省份', defaultOn: true },
  { key: 'city', label: '提及地市', defaultOn: true },
  { key: 'district', label: '提及区县', defaultOn: false },
  { key: 'region', label: '地区(兼容)', defaultOn: false },
  { key: 'orgs', label: '机构', defaultOn: false },
  { key: 'riskScore', label: '风险分', defaultOn: true },
  { key: 'confidence', label: '置信度', defaultOn: true },
  { key: 'sourceTier', label: '来源等级', defaultOn: false },
  { key: 'eventNature', label: '事件性质', defaultOn: false },
  { key: 'analysisSummary', label: '研判结论', defaultOn: false },
  { key: 'analysisReason', label: '研判依据', defaultOn: false },
  { key: 'impactSummary', label: '影响分析', defaultOn: false },
  { key: 'actionAdvice', label: '行动建议', defaultOn: false },
  { key: 'keyEvidence', label: '关键证据', defaultOn: false },
  { key: 'status', label: '状态', defaultOn: true },
  { key: 'language', label: '语种', defaultOn: false },
  { key: 'dataChannel', label: '数据通道', defaultOn: false },
  { key: 'vulnId', label: '漏洞编号', defaultOn: false },
  { key: 'cvss', label: 'CVSS', defaultOn: false },
  { key: 'publishTime', label: '发布时间', defaultOn: true },
  { key: 'crawlTime', label: '采集时间', defaultOn: false },
]

const STORAGE_KEY = 'intel-list-columns:v1'

function loadVisible(): Set<ColumnKey> {
  if (typeof window === 'undefined') {
    return new Set(COLUMNS.filter((c) => c.defaultOn).map((c) => c.key))
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as string[]
      const valid = parsed.filter((k): k is ColumnKey => COLUMNS.some((c) => c.key === k))
      if (valid.length > 0) return new Set(valid)
    }
  } catch {
    // ignore
  }
  return new Set(COLUMNS.filter((c) => c.defaultOn).map((c) => c.key))
}

function joinLabels(values: string[], dict?: Record<string, string>) {
  if (values.length === 0) return '—'
  return values.map((v) => dict?.[v] ?? v).join('、')
}

export function IntelListClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [items, setItems] = useState<IntelRow[]>([])
  const [total, setTotal] = useState(0)
  const [isPending, startTransition] = useTransition()
  const [visible, setVisible] = useState<Set<ColumnKey>>(() => loadVisible())
  const [pickerOpen, setPickerOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  const q = searchParams.get('q') ?? ''
  const scope = searchParams.get('scope') ?? ''
  const dimension = searchParams.get('dimension') ?? ''
  const domainHint = searchParams.get('domainHint') ?? ''
  const eventNature = searchParams.get('eventNature') ?? ''
  const status = searchParams.get('status') ?? ''

  const load = useCallback(async () => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (scope) params.set('scope', scope)
    if (dimension) params.set('dimension', dimension)
    if (domainHint) params.set('domainHint', domainHint)
    if (eventNature) params.set('eventNature', eventNature)
    if (status) params.set('status', status)
    params.set('minScore', '0')
    params.set('pageSize', '50')
    const res = await fetch(`/api/intel?${params}`)
    const data = await res.json()
    if (data.ok) {
      setItems(data.items)
      setTotal(data.total)
    }
  }, [q, scope, dimension, domainHint, eventNature, status])

  useEffect(() => {
    startTransition(() => {
      void load()
    })
  }, [load])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...visible]))
  }, [visible])

  const activeColumns = useMemo(() => COLUMNS.filter((c) => visible.has(c.key)), [visible])

  const updateFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString())
    if (value) params.set(key, value)
    else params.delete(key)
    router.push(`/intel?${params}`)
  }

  const toggleColumn = (key: ColumnKey) => {
    setVisible((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        if (next.size <= 1) return prev
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const resetColumns = () => {
    setVisible(new Set(COLUMNS.filter((c) => c.defaultOn).map((c) => c.key)))
  }

  const showAllColumns = () => {
    setVisible(new Set(COLUMNS.map((c) => c.key)))
  }

  const renderCell = (row: IntelRow, key: ColumnKey) => {
    switch (key) {
      case 'title':
        return (
          <Link href={`/intel/${row.id}`} className="font-medium hover:text-[#7fa8ff]">
            {row.translatedZh ?? row.title}
          </Link>
        )
      case 'titleOriginal':
        return <span className="text-[12px] text-ink-soft">{row.title}</span>
      case 'summary':
        return <span className="line-clamp-2 max-w-[280px] text-[12px] text-ink-soft">{row.summary || '—'}</span>
      case 'content':
        return (
          <span className="line-clamp-2 max-w-[320px] text-[12px] text-ink-soft">
            {row.content || '—'}
          </span>
        )
      case 'sourcePlatform':
        return <span className="whitespace-nowrap text-[12px] text-ink-soft">{row.sourcePlatform}</span>
      case 'sourceUrl':
        return (
          <a
            href={row.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="max-w-[160px] truncate text-[12px] text-cyan hover:underline"
          >
            打开材料
          </a>
        )
      case 'materialLinks': {
        const links = asStringArray(row.materialLinks)
        if (links.length === 0) return <span className="text-[12px]">—</span>
        return (
          <div className="flex max-w-[220px] flex-col gap-0.5">
            {links.slice(0, 3).map((link) => (
              <a
                key={link}
                href={link}
                target="_blank"
                rel="noreferrer"
                className="truncate text-[11px] text-cyan hover:underline"
              >
                {link}
              </a>
            ))}
            {links.length > 3 ? (
              <span className="text-[11px] text-ink-dim">+{links.length - 3}</span>
            ) : null}
          </div>
        )
      }
      case 'dimension':
        return <DimensionBadge dimension={row.dimension} />
      case 'envDimension':
        return <EnvBadges envDimension={asStringArray(row.envDimension)} />
      case 'cultureFacet':
        return (
          <span className="text-[12px]">
            {joinLabels(asStringArray(row.cultureFacet), CULTURE_FACET_LABELS)}
          </span>
        )
      case 'tags':
        return (
          <div className="flex max-w-[220px] flex-wrap gap-1">
            {asStringArray(row.tags).length === 0
              ? '—'
              : asStringArray(row.tags)
                  .slice(0, 6)
                  .map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
          </div>
        )
      case 'scope':
        return <span className="text-[12px]">{SCOPE_LABELS[row.scope] ?? row.scope}</span>
      case 'country':
        return (
          <span className="text-[12px]">
            {normalizeCountryLabel(row.country) || row.country || '—'}
          </span>
        )
      case 'province':
        return <span className="text-[12px]">{row.province || '—'}</span>
      case 'city':
        return <span className="text-[12px]">{row.city || '—'}</span>
      case 'district':
        return <span className="text-[12px]">{row.district || '—'}</span>
      case 'region':
        return <span className="text-[12px]">{row.region || '—'}</span>
      case 'orgs':
        return <span className="text-[12px]">{joinLabels(asStringArray(row.orgs))}</span>
      case 'riskScore':
        return <RiskScore score={row.riskScore} />
      case 'confidence':
        return (
          <span className="font-mono text-[12px] text-teal">
            {row.confidence == null ? '—' : row.confidence}
          </span>
        )
      case 'sourceTier':
        return <span className="text-[12px]">{row.sourceTier || '—'}</span>
      case 'eventNature':
        return <span className="text-[12px]">{row.eventNature || '—'}</span>
      case 'analysisSummary':
        return (
          <span className="line-clamp-2 max-w-[280px] text-[12px]">
            {row.analysisSummary || '—'}
          </span>
        )
      case 'analysisReason':
        return (
          <span className="line-clamp-2 max-w-[300px] text-[12px] text-ink-soft">
            {row.analysisReason || '—'}
          </span>
        )
      case 'impactSummary':
        return (
          <span className="line-clamp-2 max-w-[280px] text-[12px] text-amber/90">
            {row.impactSummary || '—'}
          </span>
        )
      case 'actionAdvice':
        return (
          <span className="line-clamp-2 max-w-[280px] text-[12px] text-teal/90">
            {row.actionAdvice || '—'}
          </span>
        )
      case 'keyEvidence':
        return (
          <span className="line-clamp-2 max-w-[300px] text-[12px] text-ink-soft">
            {joinLabels(asStringArray(row.keyEvidence))}
          </span>
        )
      case 'status':
        return <span className="text-[12px]">{INTEL_STATUS_LABELS[row.status] ?? row.status}</span>
      case 'language':
        return <span className="text-[12px]">{row.language}</span>
      case 'dataChannel':
        return (
          <span className="text-[12px]">{DATA_CHANNEL_LABELS[row.dataChannel] ?? row.dataChannel}</span>
        )
      case 'vulnId':
        return <span className="font-mono text-[12px]">{row.vulnId || '—'}</span>
      case 'cvss':
        return <span className="text-[12px]">{row.cvss ?? '—'}</span>
      case 'publishTime':
        return <span className="whitespace-nowrap text-[12px] text-ink-soft">{formatDateTime(row.publishTime)}</span>
      case 'crawlTime':
        return <span className="whitespace-nowrap text-[12px] text-ink-soft">{formatDateTime(row.crawlTime)}</span>
      default:
        return null
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title={`情报库 · 共 ${total} 条`}
        extra={
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setExportOpen(true)}>
            导出 Excel
          </button>
        }
        bodyClassName="p-4"
      >
        <div className="grid gap-3 md:grid-cols-6">
          <input
            className="field md:col-span-2"
            placeholder="搜索标题 / 摘要"
            defaultValue={q}
            onKeyDown={(e) => {
              if (e.key === 'Enter') updateFilter('q', (e.target as HTMLInputElement).value)
            }}
          />
          <select className="field" value={scope} onChange={(e) => updateFilter('scope', e.target.value)}>
            <option value="">全部范围</option>
            {Object.entries(SCOPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            className="field"
            value={domainHint}
            onChange={(e) => updateFilter('domainHint', e.target.value)}
          >
            <option value="">十二类问题</option>
            {Object.entries(DOMAIN_HINT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {k} {v}
              </option>
            ))}
          </select>
          <select
            className="field"
            value={eventNature}
            onChange={(e) => updateFilter('eventNature', e.target.value)}
          >
            <option value="">事件性质</option>
            {Object.entries(EVENT_NATURE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select className="field" value={dimension} onChange={(e) => updateFilter('dimension', e.target.value)}>
            <option value="">主题五维</option>
            {Object.entries(DIMENSION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <div className="relative">
            <button type="button" className="btn w-full" onClick={() => setPickerOpen((v) => !v)}>
              显示字段 ({activeColumns.length}/{COLUMNS.length})
            </button>
            {pickerOpen ? (
              <div className="absolute right-0 z-30 mt-2 w-[280px] rounded-lg border border-line bg-shell/95 p-3 shadow-xl backdrop-blur">
                <div className="mb-2 flex gap-2">
                  <button type="button" className="btn btn-sm" onClick={showAllColumns}>
                    全选
                  </button>
                  <button type="button" className="btn btn-sm" onClick={resetColumns}>
                    默认
                  </button>
                </div>
                <div className="max-h-[320px] space-y-1 overflow-auto">
                  {COLUMNS.map((col) => (
                    <label key={col.key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-[13px] hover:bg-panel-2">
                      <input
                        type="checkbox"
                        checked={visible.has(col.key)}
                        onChange={() => toggleColumn(col.key)}
                      />
                      {col.label}
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </Panel>

      <Panel bodyClassName="p-0">
        {isPending ? (
          <div className="p-8 text-center text-[13px] text-ink-soft">加载中…</div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <Empty />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  {activeColumns.map((col) => (
                    <th key={col.key}>{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id} className="list-row">
                    {activeColumns.map((col) => (
                      <td key={col.key} className={col.key === 'title' ? 'min-w-[220px] max-w-[360px]' : undefined}>
                        {renderCell(row, col.key)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <IntelExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        totalMatched={total}
        filters={{ q, scope, dimension, domainHint, eventNature, status }}
      />
    </div>
  )
}
