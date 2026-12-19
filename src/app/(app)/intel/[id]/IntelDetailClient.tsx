'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import {
  CULTURE_FACETS,
  DATA_CHANNEL_LABELS,
  DIMENSION_LABELS,
  ENV_DIMENSIONS,
  INTEL_STATUS_LABELS,
  SCOPE_LABELS,
} from '@/lib/constants'
import { asStringArray } from '@/lib/json-utils'
import {
  CultureBadges,
  DimensionBadge,
  EnvBadges,
  Panel,
  RiskScore,
  TicketLink,
  formatDateTime,
} from '@/components/ui'

interface IntelDetailProps {
  userId: string
  intel: {
    id: string
    title: string
    translatedZh: string | null
    summary: string | null
    content: string | null
    sourceUrl: string
    materialLinks: unknown
    sourcePlatform: string
    publishTime: string
    language: string
    dimension: string
    envDimension: unknown
    cultureFacet: unknown
    favoritedBy: unknown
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
    status: string
    dataChannel: string
    vulnId: string | null
    cvss: number | null
    tickets: Array<{ id: string; ticketNo: string; status: string }>
  }
  eventTypes: Array<{ id: string; name: string; code: string }>
}

export function IntelDetailClient({ userId, intel, eventTypes }: IntelDetailProps) {
  const router = useRouter()
  const [dimension, setDimension] = useState(intel.dimension)
  const [envDimension, setEnvDimension] = useState<string[]>(asStringArray(intel.envDimension))
  const [cultureFacet, setCultureFacet] = useState<string[]>(asStringArray(intel.cultureFacet))
  const [riskScore, setRiskScore] = useState(intel.riskScore)
  const [status, setStatus] = useState(intel.status)
  const [favorited, setFavorited] = useState(asStringArray(intel.favoritedBy).includes(userId))
  const [eventTypeId, setEventTypeId] = useState('T05')
  const [eventLevel, setEventLevel] = useState(2)
  const [message, setMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const tags = asStringArray(intel.tags)
  const orgs = asStringArray(intel.orgs)
  const materialLinks = (() => {
    const links = asStringArray(intel.materialLinks)
    if (links.length > 0) return links
    return intel.sourceUrl ? [intel.sourceUrl] : []
  })()

  const toggleEnv = (key: string) => {
    setEnvDimension((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  const toggleCulture = (key: string) => {
    setCultureFacet((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  const saveRetag = () => {
    startTransition(async () => {
      const res = await fetch(`/api/intel/${intel.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dimension, envDimension, cultureFacet, riskScore, status }),
      })
      const data = await res.json()
      setMessage(data.ok ? '改标已保存' : data.error ?? '保存失败')
      router.refresh()
    })
  }

  const toggleFavorite = () => {
    startTransition(async () => {
      const next = !favorited
      const res = await fetch(`/api/intel/${intel.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite: next }),
      })
      const data = await res.json()
      if (data.ok) {
        setFavorited(next)
        setMessage(next ? '已收藏' : '已取消收藏')
      } else {
        setMessage(data.error ?? '操作失败')
      }
    })
  }

  const convertToTicket = () => {
    startTransition(async () => {
      const res = await fetch('/api/intel/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intelId: intel.id, eventTypeId, eventLevel }),
      })
      const data = await res.json()
      if (data.ok) {
        router.push(`/tickets/${data.ticketId}`)
      } else {
        setMessage(data.error ?? '转单失败')
      }
    })
  }

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="flex flex-col gap-4 xl:col-span-2">
        <Panel title={intel.translatedZh ?? intel.title} bodyClassName="p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            <DimensionBadge dimension={intel.dimension} />
            <EnvBadges envDimension={asStringArray(intel.envDimension)} />
            <CultureBadges cultureFacet={asStringArray(intel.cultureFacet)} />
            <span className="tag">{SCOPE_LABELS[intel.scope]}</span>
            <RiskScore score={intel.riskScore} />
            {intel.vulnId ? <span className="tag font-mono">{intel.vulnId}</span> : null}
          </div>
          {intel.translatedZh && intel.language !== 'zh' ? (
            <p className="mb-2 text-[12px] text-ink-soft">原文：{intel.title}</p>
          ) : null}
          {intel.summary ? (
            <div className="mb-3">
              <div className="mb-1 text-[12px] text-ink-dim">摘要</div>
              <p className="text-[14px] leading-relaxed">{intel.summary}</p>
            </div>
          ) : null}
          <div className="mb-3">
            <div className="mb-1 text-[12px] text-ink-dim">正文（中文）</div>
            <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink-soft">
              {intel.content?.trim() || '暂无正文（待分析任务抓取并译为中文）'}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-[12px] text-ink-soft">
            <span>{intel.sourcePlatform}</span>
            <span>·</span>
            <span>{formatDateTime(intel.publishTime)}</span>
          </div>
          <div className="mt-3">
            <div className="mb-1 text-[12px] text-ink-dim">材料链接</div>
            <ul className="space-y-1 text-[13px]">
              {materialLinks.map((link) => (
                <li key={link}>
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-[#7fa8ff] hover:underline"
                  >
                    {link}
                    {link === intel.sourceUrl ? '（主）' : ''}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          {tags.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1">
              {tags.map((tag) => (
                <span key={tag} className="tag">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
          {orgs.length > 0 ? (
            <div className="mt-2 text-[12px] text-ink-soft">涉及机构：{orgs.join('、')}</div>
          ) : null}
        </Panel>

        <Panel title="治理解读（宣贯口径）" bodyClassName="p-4">
          <div className="mb-2 flex flex-wrap gap-2 text-[12px] text-ink-soft">
            {intel.confidence != null ? <span>置信度 {intel.confidence}</span> : null}
            {intel.sourceTier ? <span>来源层级 {intel.sourceTier}</span> : null}
            {intel.eventNature ? <span>事件性质 {intel.eventNature}</span> : null}
          </div>
          <dl className="grid gap-3 text-[13px] leading-relaxed">
            <div>
              <dt className="text-[11px] text-ink-dim">发生了什么 / 研判摘要</dt>
              <dd>{intel.analysisSummary?.trim() || '暂无（待分析包写入 analysisSummary）'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-dim">为何相关（依据）</dt>
              <dd>{intel.analysisReason?.trim() || '暂无'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-dim">影响谁 / 影响什么</dt>
              <dd>{intel.impactSummary?.trim() || '暂无'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-dim">建议关注或动作</dt>
              <dd>{intel.actionAdvice?.trim() || '暂无'}</dd>
            </div>
          </dl>
          {asStringArray(intel.keyEvidence).length > 0 ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[12px] text-ink-soft">
              {asStringArray(intel.keyEvidence).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          ) : null}
        </Panel>

        {intel.tickets.length > 0 ? (
          <Panel title="关联工单" bodyClassName="p-4">
            <ul className="flex flex-col gap-2">
              {intel.tickets.map((t) => (
                <li key={t.id}>
                  <TicketLink id={t.id} ticketNo={t.ticketNo} /> · {t.status}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>

      <div className="flex flex-col gap-4">
        <Panel title="人工改标（双轴）" bodyClassName="p-4">
          <div className="flex flex-col gap-3">
            <div>
              <label className="label">主题五维（主轴）</label>
              <select className="field" value={dimension} onChange={(e) => setDimension(e.target.value)}>
                {Object.entries(DIMENSION_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">环境四维（副轴，可多选）</label>
              <div className="flex flex-wrap gap-2">
                {ENV_DIMENSIONS.map((env) => (
                  <label key={env.key} className="flex items-center gap-1 text-[12px]">
                    <input
                      type="checkbox"
                      checked={envDimension.includes(env.key)}
                      onChange={() => toggleEnv(env.key)}
                    />
                    {env.label}
                  </label>
                ))}
              </div>
            </div>
            {envDimension.includes('culture_diff') ? (
              <div>
                <label className="label">文化差异子标签</label>
                <div className="flex flex-wrap gap-2">
                  {CULTURE_FACETS.map((facet) => (
                    <label key={facet.key} className="flex items-center gap-1 text-[12px]">
                      <input
                        type="checkbox"
                        checked={cultureFacet.includes(facet.key)}
                        onChange={() => toggleCulture(facet.key)}
                      />
                      {facet.label}
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
            <div>
              <label className="label">风险分（0-100）</label>
              <input
                className="field"
                type="number"
                min={0}
                max={100}
                value={riskScore}
                onChange={(e) => setRiskScore(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="label">状态</label>
              <select className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
                {Object.entries(INTEL_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className="btn btn-primary" disabled={isPending} onClick={saveRetag}>
              保存改标
            </button>
            <button type="button" className="btn" disabled={isPending} onClick={toggleFavorite}>
              {favorited ? '★ 已收藏' : '☆ 收藏'}
            </button>
          </div>
        </Panel>

        <Panel title="一键转工单" bodyClassName="p-4">
          <div className="flex flex-col gap-3">
            <div>
              <label className="label">事件类型</label>
              <select className="field" value={eventTypeId} onChange={(e) => setEventTypeId(e.target.value)}>
                {eventTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">响应级别</label>
              <select className="field" value={eventLevel} onChange={(e) => setEventLevel(Number(e.target.value))}>
                <option value={1}>一级（特别重大）</option>
                <option value={2}>二级（重大）</option>
                <option value={3}>三级（较大）</option>
                <option value={4}>四级（一般）</option>
              </select>
            </div>
            <button type="button" className="btn btn-primary" disabled={isPending} onClick={convertToTicket}>
              创建工单
            </button>
            <p className="text-[11px] text-ink-soft">
              转单后自动套用对应类型的 12 类专属流程与字段包。
            </p>
          </div>
        </Panel>

        <Panel title="元数据" bodyClassName="p-4 text-[12px] text-ink-soft">
          <div className="flex flex-col gap-1">
            <div>数据通道：{DATA_CHANNEL_LABELS[intel.dataChannel] ?? intel.dataChannel}</div>
            <div>语种：{intel.language}</div>
            {intel.country ? <div>提及国家：{intel.country}</div> : null}
            {intel.province ? <div>提及省份：{intel.province}</div> : null}
            {intel.city ? <div>提及地市：{intel.city}</div> : null}
            {intel.district ? <div>提及区县：{intel.district}</div> : null}
            {!intel.city && !intel.province && intel.region ? (
              <div>地区：{intel.region}</div>
            ) : null}
            {intel.cvss ? <div>CVSS：{intel.cvss}</div> : null}
          </div>
        </Panel>

        {message ? (
          <div className="rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-[12px]">{message}</div>
        ) : null}

        <Link href="/intel" className="btn">
          ← 返回情报库
        </Link>
      </div>
    </div>
  )
}
