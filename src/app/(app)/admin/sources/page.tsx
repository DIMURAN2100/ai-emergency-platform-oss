'use client'

import { useEffect, useMemo, useState } from 'react'
import { Panel, formatDateTime } from '@/components/ui'

interface SourceRow {
  id: string
  name: string
  url: string
  scope: string
  language: string
  enabled: boolean
  lastRunAt: string | null
  lastCount: number
  lastError: string | null
  tags?: string[]
  note?: string | null
}

interface QueryRow {
  id: string
  label: string
  scopeHint: string
  expression: string
  enabled: boolean
}

interface OrgRow {
  name: string
  aliases: string[]
  category: string
  region: string
  note: string | null
}

interface Meta {
  sourcesDescription: string | null
  searchDescription: string | null
  rssCount: number
  rssEnabled: number
  queryCount: number
  queryEnabled: number
  watchlistCount: number
}

type Tab = 'rss' | 'orgs' | 'queries'

const TAB_LABEL: Record<Tab, string> = {
  rss: 'RSS 采集源',
  orgs: '重点企业名单',
  queries: '检索式',
}

const CATEGORY_LABEL: Record<string, string> = {
  'ai-lab': 'AI 实验室',
  'chip-robot': '算力/机器人平台',
  'cloud-ai': '云/AI',
  'cloud-robot': '云/物流机器人',
  'humanoid-robot': '人形机器人',
  'service-robot': '服务机器人',
  'industrial-robot': '工业机器人',
  cobot: '协作机器人',
  'embodied-ai': '具身智能',
  'logistics-robot': '物流机器人',
  'ai-cloud': '国内云/大模型',
  other: '其他',
}

export default function SourcesAdminPage() {
  const [tab, setTab] = useState<Tab>('rss')
  const [sources, setSources] = useState<SourceRow[]>([])
  const [queries, setQueries] = useState<QueryRow[]>([])
  const [orgs, setOrgs] = useState<OrgRow[]>([])
  const [meta, setMeta] = useState<Meta | null>(null)
  const [scopeFilter, setScopeFilter] = useState<string>('all')

  useEffect(() => {
    fetch('/api/admin/sources')
      .then((r) => r.json())
      .then((d) => {
        if (!d.ok) return
        setSources(d.sources ?? [])
        setQueries(d.queries ?? [])
        setOrgs(d.watchlistOrgs ?? [])
        setMeta(d.meta ?? null)
      })
  }, [])

  const toggle = async (id: string, enabled: boolean) => {
    await fetch('/api/admin/sources', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, enabled }),
    })
    setSources((prev) => prev.map((s) => (s.id === id ? { ...s, enabled } : s)))
  }

  const filteredSources = useMemo(() => {
    if (scopeFilter === 'all') return sources
    return sources.filter((s) => s.scope === scopeFilter)
  }, [sources, scopeFilter])

  const filteredOrgs = useMemo(() => {
    if (scopeFilter === 'all') return orgs
    if (scopeFilter === 'domestic' || scopeFilter === 'local') {
      return orgs.filter((o) => o.region === 'china')
    }
    return orgs.filter((o) => o.region === 'global')
  }, [orgs, scopeFilter])

  const filteredQueries = useMemo(() => {
    if (scopeFilter === 'all') return queries
    return queries.filter((q) => q.scopeHint === scopeFilter)
  }, [queries, scopeFilter])

  return (
    <div className="space-y-4">
      <Panel title="监控目标总览">
        <p className="mb-3 text-[13px] text-ink-soft">
          采集分两层：<strong>RSS 白名单</strong>做权威底盘（国内已叠加中文 AI/科技媒体）；多数人形机器人厂商无官方
          RSS，靠<strong>重点企业名单 + 检索式</strong>补齐。检索默认
          <code className="mx-1">preferScope=domestic_first</code>
          ，优先补国内/本地。配置文件：
          <code className="mx-1">config/intel-sources.json</code> /
          <code className="mx-1">config/intel-search-queries.json</code>
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="RSS 源" value={`${meta?.rssEnabled ?? '—'} / ${meta?.rssCount ?? sources.length}`} hint="启用 / 总计" />
          <StatCard label="重点企业" value={String(meta?.watchlistCount ?? orgs.length)} hint="检索监控对象" />
          <StatCard
            label="检索式"
            value={`${meta?.queryEnabled ?? '—'} / ${meta?.queryCount ?? queries.length}`}
            hint="启用 / 总计"
          />
        </div>
      </Panel>

      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(TAB_LABEL) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`btn btn-sm ${tab === key ? 'btn-primary' : ''}`}
            onClick={() => setTab(key)}
          >
            {TAB_LABEL[key]}
            <span className="ml-1 opacity-70">
              (
              {key === 'rss' ? sources.length : key === 'orgs' ? orgs.length : queries.length}
              )
            </span>
          </button>
        ))}
        <select
          className="ml-auto rounded border border-line bg-panel px-2 py-1 text-[12px]"
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value)}
        >
          <option value="all">全部范围</option>
          <option value="global">全球</option>
          <option value="domestic">国内</option>
          <option value="local">本地</option>
        </select>
      </div>

      {tab === 'rss' ? (
        <Panel title={`RSS 采集源 · ${filteredSources.length}`} bodyClassName="p-0">
          <table className="data-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>标签</th>
                <th>URL</th>
                <th>范围</th>
                <th>上次采集</th>
                <th>条数</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredSources.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap">{s.name}</td>
                  <td className="max-w-[140px] text-[11px] text-ink-soft">
                    {(s.tags ?? []).join(', ') || '—'}
                  </td>
                  <td className="max-w-[260px] truncate text-[11px] text-ink-soft" title={s.url}>
                    {s.url}
                  </td>
                  <td className="text-[12px]">{s.scope}</td>
                  <td className="whitespace-nowrap text-[11px]">
                    {s.lastRunAt ? formatDateTime(s.lastRunAt) : '—'}
                  </td>
                  <td>{s.lastCount}</td>
                  <td className="text-[12px]">{s.enabled ? '启用' : '停用'}</td>
                  <td>
                    <button type="button" className="btn btn-sm" onClick={() => toggle(s.id, !s.enabled)}>
                      {s.enabled ? '停用' : '启用'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sources.some((s) => s.lastError) ? (
            <div className="border-t border-line p-3 text-[11px] text-danger">
              最近错误：{sources.find((s) => s.lastError)?.lastError}
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === 'orgs' ? (
        <Panel title={`重点企业名单 · ${filteredOrgs.length}`} bodyClassName="p-0">
          <div className="border-b border-line px-3 py-2 text-[12px] text-ink-soft">
            Boston Dynamics / Figure / Tesla Optimus 等多数无官方 RSS，靠本名单驱动检索与研判关联。
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>企业</th>
                <th>类别</th>
                <th>区域</th>
                <th>别名 / 产品线</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrgs.map((o) => (
                <tr key={o.name}>
                  <td className="whitespace-nowrap font-medium">{o.name}</td>
                  <td className="text-[12px]">{CATEGORY_LABEL[o.category] ?? o.category}</td>
                  <td className="text-[12px]">{o.region === 'china' ? '国内' : '全球'}</td>
                  <td className="max-w-[280px] text-[11px] text-ink-soft">{o.aliases.join(' · ')}</td>
                  <td className="max-w-[220px] text-[11px] text-ink-soft">{o.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}

      {tab === 'queries' ? (
        <Panel title={`检索式 · ${filteredQueries.length}`} bodyClassName="p-0">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>名称</th>
                <th>范围</th>
                <th>表达式</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {filteredQueries.map((q) => (
                <tr key={q.id}>
                  <td className="whitespace-nowrap text-[11px] text-ink-soft">{q.id}</td>
                  <td className="whitespace-nowrap">{q.label}</td>
                  <td className="text-[12px]">{q.scopeHint}</td>
                  <td className="max-w-[420px] text-[11px] text-ink-soft" title={q.expression}>
                    {q.expression}
                  </td>
                  <td className="text-[12px]">{q.enabled ? '启用' : '停用'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
    </div>
  )
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded border border-line bg-panel-2/40 px-3 py-2">
      <div className="text-[11px] text-ink-soft">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-[11px] text-ink-soft">{hint}</div>
    </div>
  )
}
