import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { recordAudit } from '@/lib/audit'
import { RISK_SCORE_THRESHOLD } from '@/lib/constants'
import { inferGeoFromText, inferScopeFromGeo } from '@/lib/geo'
import { inferScope, normalizeUrl, tagIntel } from '@/lib/intel-tagging'
import { normalizeIntelItemAxes } from '@/lib/intel-normalize'
import { detectLanguage, translateToZh } from '@/lib/translate'

export const runtime = 'nodejs'

const itemSchema = z.object({
  title: z.string().min(2).max(500),
  summary: z.string().max(4000).optional(),
  /** 中文正文，≤5000 字 */
  content: z.string().max(5000).optional(),
  sourceUrl: z.string().url(),
  /** 材料链接列表，建议含 sourceUrl */
  materialLinks: z.array(z.string().url()).max(20).optional(),
  sourcePlatform: z.string().min(1).max(120),
  publishTime: z.string().datetime({ offset: true }).or(z.string().min(4)),
  language: z.enum(['zh', 'en']).optional(),
  translatedZh: z.string().max(4000).optional(),
  // 采集端可给出建议值，服务端会做兜底与覆盖
  dimension: z.enum(['risk_mgmt', 'model_dev', 'sys_deploy', 'app_runtime', 'industry']).optional(),
  envDimension: z.array(z.string()).optional(),
  cultureFacet: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  scope: z.enum(['global', 'domestic', 'local']).optional(),
  country: z.string().max(80).optional(),
  province: z.string().max(80).optional(),
  city: z.string().max(80).optional(),
  district: z.string().max(80).optional(),
  region: z.string().max(80).optional(),
  orgs: z.array(z.string()).optional(),
  riskScore: z.number().min(0).max(100).optional(),
  confidence: z.number().min(0).max(100).optional(),
  sourceTier: z.enum(['official', 'primary', 'mainstream', 'industry', 'community']).optional(),
  eventNature: z.enum(['incident', 'vulnerability', 'policy', 'research', 'industry']).optional(),
  analysisSummary: z.string().max(1000).optional(),
  analysisReason: z.string().max(3000).optional(),
  impactSummary: z.string().max(2000).optional(),
  actionAdvice: z.string().max(2000).optional(),
  keyEvidence: z.array(z.string().max(500)).max(3).optional(),
  eventClusterId: z.string().max(160).optional(),
  domainHint: z
    .enum(['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10', 'T11', 'T12'])
    .optional(),
  analyzedBy: z.string().max(160).optional(),
  analysisBatch: z.string().max(200).optional(),
  publishTimeReliable: z.boolean().optional(),
  dataChannel: z.enum(['public_crawl', 'opinion_api', 'vendor_feed', 'manual']).optional(),
  vulnId: z.string().max(60).optional(),
  vulnIds: z.array(z.string().max(60)).max(20).optional(),
  vulnStatus: z.enum(['unknown', 'poc', 'exploited', 'patched']).optional(),
  affectedProducts: z.array(z.string().max(160)).max(20).optional(),
  cvss: z.number().min(0).max(10).optional(),
})

const payloadSchema = z.object({
  runId: z.string().optional(),
  channel: z.enum(['public_crawl', 'opinion_api', 'vendor_feed', 'manual']).default('public_crawl'),
  items: z.array(itemSchema).min(1).max(300),
})

function parsePublishTime(raw: string): Date {
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

export async function POST(request: Request) {
  const expected = process.env.INGEST_TOKEN
  if (!expected) {
    return NextResponse.json({ ok: false, error: '服务端未配置 INGEST_TOKEN' }, { status: 500 })
  }

  const authorization = request.headers.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (token !== expected) {
    return NextResponse.json({ ok: false, error: '鉴权失败' }, { status: 401 })
  }

  const body = await request.json().catch(() => null)
  const normalizedBody =
    body && typeof body === 'object' && Array.isArray((body as { items?: unknown }).items)
      ? {
          ...(body as Record<string, unknown>),
          items: ((body as { items: unknown[] }).items).map((item) =>
            item && typeof item === 'object'
              ? normalizeIntelItemAxes(item as Record<string, unknown>)
              : item,
          ),
        }
      : body
  const parsed = payloadSchema.safeParse(normalizedBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: `参数校验失败：${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}` },
      { status: 400 },
    )
  }

  const { items, channel } = parsed.data
  const run = await prisma.collectRun.create({
    data: { channel, fetched: items.length },
  })

  let inserted = 0
  let skipped = 0
  let failed = 0
  const lowScore: string[] = []

  for (const item of items) {
    try {
      const sourceUrl = normalizeUrl(item.sourceUrl)
      const sourceUrlHash = createHash('sha256').update(sourceUrl).digest('hex')

      const existing = await prisma.intel.findUnique({
        where: { sourceUrlHash },
        select: { id: true },
      })
      if (existing) {
        skipped += 1
        continue
      }

      const language = item.language ?? detectLanguage(item.title)
      const tagging = tagIntel({ title: item.title, summary: item.summary, content: item.content })
      const riskScore = item.riskScore ?? tagging.riskScore

      let translatedZh = item.translatedZh ?? null
      if (!translatedZh && language !== 'zh') {
        const result = await translateToZh(item.title, language)
        translatedZh = result?.text ?? null
      }

      const geo = inferGeoFromText({
        text: [item.title, translatedZh, item.summary, item.analysisSummary, item.sourcePlatform]
          .filter(Boolean)
          .join(' '),
        scope: item.scope,
        country: item.country,
        province: item.province,
        city: item.city,
        district: item.district,
        region: item.region,
      })
      const scope =
        item.scope ??
        inferScopeFromGeo(geo, inferScope(sourceUrl, language))

      if (riskScore < RISK_SCORE_THRESHOLD) lowScore.push(item.title)

      await prisma.intel.create({
        data: {
          title: item.title,
          summary: item.summary ?? null,
          content: item.content?.trim()
            ? item.content.trim().slice(0, 5000)
            : null,
          sourceUrl,
          sourceUrlHash,
          materialLinks: (() => {
            const links = (item.materialLinks ?? []).map((u) => u.trim()).filter(Boolean)
            if (!links.includes(sourceUrl)) links.unshift(sourceUrl)
            return [...new Set(links)].slice(0, 20)
          })(),
          sourcePlatform: item.sourcePlatform,
          publishTime: parsePublishTime(item.publishTime),
          language,
          translatedZh,
          dimension: item.dimension ?? tagging.dimension,
          envDimension: item.envDimension ?? tagging.envDimension,
          cultureFacet: item.cultureFacet ?? tagging.cultureFacet,
          tags: item.tags ?? tagging.tags,
          scope,
          geoDomestic: geo.geoDomestic,
          country: geo.country,
          province: geo.province,
          city: geo.city,
          district: geo.district,
          region: geo.region,
          orgs: item.orgs ?? [],
          riskScore,
          confidence: item.confidence ?? null,
          sourceTier: item.sourceTier ?? null,
          eventNature: item.eventNature ?? null,
          analysisSummary: item.analysisSummary ?? null,
          analysisReason: item.analysisReason ?? null,
          impactSummary: item.impactSummary ?? null,
          actionAdvice: item.actionAdvice ?? null,
          keyEvidence: item.keyEvidence ?? [],
          eventClusterId: item.eventClusterId ?? null,
          domainHint: item.domainHint ?? null,
          analyzedBy: item.analyzedBy ?? null,
          analysisBatch: item.analysisBatch ?? null,
          publishTimeReliable: item.publishTimeReliable ?? true,
          dataChannel: item.dataChannel ?? channel,
          // 低分不进大屏，落「待复核」由分析员人工判定
          status: riskScore < RISK_SCORE_THRESHOLD ? 'review' : 'tagged',
          vulnId: item.vulnId ?? tagging.vulnId,
          vulnIds: item.vulnIds ?? (item.vulnId ? [item.vulnId] : tagging.vulnId ? [tagging.vulnId] : []),
          vulnStatus: item.vulnStatus ?? null,
          affectedProducts: item.affectedProducts ?? [],
          cvss: item.cvss ?? null,
        },
      })
      inserted += 1
    } catch (error) {
      failed += 1
      console.error('[ingest] 单条入库失败', error)
    }
  }

  await prisma.collectRun.update({
    where: { id: run.id },
    data: { finishedAt: new Date(), inserted, skipped, failed },
  })

  await recordAudit({
    action: 'intel_ingest',
    target: 'intel',
    targetId: run.id,
    detail: { channel, fetched: items.length, inserted, skipped, failed, lowScore: lowScore.length },
  })

  return NextResponse.json({
    ok: true,
    runId: run.id,
    fetched: items.length,
    inserted,
    skipped,
    failed,
    pendingReview: lowScore.length,
  })
}
