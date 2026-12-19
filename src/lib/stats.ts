import { prisma } from './db'
import {
  displayRegion,
  FORBIDDEN_GEO_LABELS,
  normalizeCountryLabel,
  normalizeGeoLabel,
} from './geo'
import { asStringArray } from './json-utils'
import {
  DIMENSIONS,
  DOMAIN_HINTS,
  ENV_DIMENSIONS,
  OPEN_STATUSES,
  RISK_SCORE_THRESHOLD,
  SCOPES,
} from './constants'
import { parseEnvPillars } from './briefing-format'

/** 区域热力不统计的模糊/非主权国家主体 */
const NON_SPECIFIC_GEO = new Set([
  '多国',
  '全球',
  '跨国',
  '欧盟', // 超国家主体，不是主权国家，不进「国家」TOP10
  '未知',
  '不详',
  'worldwide',
  'global',
  'EU',
  ...FORBIDDEN_GEO_LABELS,
])

export interface SituationIntelCard {
  id: string
  title: string
  brief: string | null
  tags: string[]
  riskScore: number
  platform: string
  publishTime: string
  scope: string
  country: string | null
  province: string | null
  city: string | null
  district: string | null
  region: string | null
  dimension: string
  envDimension: string[]
  confidence: number | null
  sourceTier: string | null
  eventNature: string | null
  analysisSummary: string | null
  impactSummary: string | null
  actionAdvice: string | null
  keyEvidence: string[]
  vulnId?: string | null
  cvss?: number | null
  domainHint?: string | null
  language?: string | null
}

/** 大屏挂载的今日要点（来自宣贯日报） */
export interface SituationBriefingPoint {
  rank: number
  title: string
  whatHappened?: string
  whyRelevant?: string
  impactWho?: string
  advice?: string
  envDimension?: string
  scope?: string
  riskScore?: number
  sourceUrl?: string
  intelIds?: string[]
}

/** 大屏四框：优先读日报 statsSnapshot.envPillars */
export interface SituationEnvPillar {
  gap: boolean
  title: string
  whatHappened: string
  impactWho: string
  advice: string
}

export interface SituationTodayBriefing {
  id: string
  title: string
  status: string
  periodStart: string
  /** 开篇导语 / 今日态势一句 */
  lead: string | null
  /** 三大关注（来自 statsSnapshot.topFocus） */
  topFocus: string[]
  /** 环境四维要点（应急助手写入；大屏主数据） */
  envPillars: Record<string, SituationEnvPillar> | null
  points: SituationBriefingPoint[]
  coverageNotes: string | null
}

export interface SituationStats {
  scope: string
  totalIntel: number
  highRisk: number
  pendingReview: number
  last24h: number
  sourceCount: number
  averageRisk: number
  averageConfidence: number | null
  /** 窗口内最高风险门槛情报的最大稿件发布时间 */
  latestPublishAt: string | null
  /** 窗口内情报最大入库/采集时间（反映库是否在更新） */
  latestCrawlAt: string | null
  /** @deprecated 兼容旧字段：等于 latestPublishAt */
  latestAt: string | null
  scopeCounts: { global: number; domestic: number; local: number }
  /** 全球占比；十二类有信号维数；已打标占比；非中文源；政策/机器人条数 */
  coverage: {
    globalPct: number
    domainHintsHit: number
    domainTaggedPct: number
    nonZhPct: number
    policyCount: number
    robotCount: number
  }
  riskBands: { critical: number; high: number; medium: number }
  dimensions: Array<{ key: string; label: string; count: number }>
  /** 环境四维仍计算（交叉分析/简报用），大屏主展示改为 domainHints */
  envDimensions: Array<{ key: string; label: string; count: number }>
  domainHints: Array<{ key: string; label: string; count: number }>
  /** 国家视角 TOP */
  countries: Array<{ name: string; count: number }>
  /** 省/州视角 TOP（国内重点） */
  provinces: Array<{ name: string; count: number }>
  /** 城市视角 TOP */
  cities: Array<{ name: string; count: number }>
  /** 区县视角 TOP（本市重点） */
  districts: Array<{ name: string; count: number }>
  trend: Array<{ date: string; count: number; highRisk: number }>
  hotOverseas: SituationIntelCard[]
  hotDomestic: SituationIntelCard[]
  focusIntel: SituationIntelCard[]
  securityFeed: SituationIntelCard[]
  policyFeed: SituationIntelCard[]
  industryFeed: SituationIntelCard[]
  researchFeed: SituationIntelCard[]
  /** 主题统计用（机器人域），不作为研判流并列 Tab */
  robotFeed: SituationIntelCard[]
  topTags: Array<{ name: string; count: number }>
  orgRanking: Array<{ name: string; count: number }>
  vulnBuzz: SituationIntelCard[]
  todayBriefing: SituationTodayBriefing | null
}

function isRobotRow(row: {
  domainHint?: string | null
  tags: unknown
  title: string
  translatedZh: string | null
}): boolean {
  if (row.domainHint === 'T05' || row.domainHint === 'T06') return true
  const blob = `${row.translatedZh ?? ''} ${row.title} ${asStringArray(row.tags).join(' ')}`
  return /机器人|具身|机器狗|人形|协作机器人|Boston Dynamics|Unitree|宇树|优必选/i.test(blob)
}

function isPolicyRow(row: { eventNature: string | null; envDimension: unknown; tags: unknown }): boolean {
  if (row.eventNature === 'policy') return true
  if (asStringArray(row.envDimension).includes('policy_env')) return true
  return asStringArray(row.tags).some((t) => /政策|法规|监管|合规|标准|AI法案/.test(t))
}

function isIndustryRow(row: { eventNature: string | null; dimension: string }): boolean {
  return row.eventNature === 'industry' || row.dimension === 'industry'
}

function isResearchRow(row: { eventNature: string | null; tags: unknown; title: string }): boolean {
  if (row.eventNature === 'research') return true
  if (asStringArray(row.tags).some((t) => /研究|论文|arxiv|preprint/i.test(t))) return true
  return /arxiv|预印本|学术|论文/i.test(row.title)
}

function isSecurityRow(row: {
  eventNature: string | null
  dimension: string
  vulnId?: string | null
}): boolean {
  // 漏洞通告归入安全事件，不与「产业/政策」并列另开主题维
  if (row.vulnId) return true
  if (row.eventNature === 'incident' || row.eventNature === 'vulnerability') return true
  return ['risk_mgmt', 'model_dev', 'sys_deploy', 'app_runtime'].includes(row.dimension)
}

function monthStart(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1)
}

function daysAgo(n: number): Date {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(0, 0, 0, 0)
  return d
}

/** 按 Asia/Shanghai 日历日取 YYYY-MM-DD，避免 toISOString() 把东八区午夜收成前一天 */
function calendarDayKey(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value)
}

function toCard(row: {
  id: string
  title: string
  translatedZh: string | null
  summary: string | null
  tags: unknown
  riskScore: number
  sourcePlatform: string
  publishTime: Date
  scope: string
  country: string | null
  province?: string | null
  city?: string | null
  district?: string | null
  region: string | null
  dimension: string
  envDimension: unknown
  confidence: number | null
  sourceTier: string | null
  eventNature: string | null
  analysisSummary: string | null
  impactSummary: string | null
  actionAdvice: string | null
  keyEvidence: unknown
  vulnId?: string | null
  cvss?: number | null
  domainHint?: string | null
  language?: string | null
}): SituationIntelCard {
  return {
    id: row.id,
    title: row.translatedZh ?? row.title,
    brief: row.summary,
    tags: asStringArray(row.tags).slice(0, 4),
    riskScore: row.riskScore,
    platform: row.sourcePlatform,
    publishTime: row.publishTime.toISOString(),
    scope: row.scope,
    country: row.country ?? null,
    province: row.province ?? null,
    city: row.city ?? null,
    district: row.district ?? null,
    region:
      displayRegion({
        city: row.city ?? null,
        province: row.province ?? null,
        region: row.region ?? null,
      }) ?? null,
    dimension: row.dimension,
    envDimension: asStringArray(row.envDimension),
    confidence: row.confidence,
    sourceTier: row.sourceTier,
    eventNature: row.eventNature,
    analysisSummary: row.analysisSummary,
    impactSummary: row.impactSummary,
    actionAdvice: row.actionAdvice,
    keyEvidence: asStringArray(row.keyEvidence),
    vulnId: row.vulnId ?? null,
    cvss: row.cvss ?? null,
    domainHint: row.domainHint ?? null,
    language: row.language ?? null,
  }
}

export async function getSituationStats(scope: string): Promise<SituationStats> {
  const baseWhere =
    scope === 'all'
      ? { status: { not: 'ignored' as const }, riskScore: { gte: RISK_SCORE_THRESHOLD } }
      : { scope, status: { not: 'ignored' as const }, riskScore: { gte: RISK_SCORE_THRESHOLD } }

  const since30 = daysAgo(30)
  const windowWhere = { ...baseWhere, publishTime: { gte: since30 } }
  const [intelRows, highRisk, pendingReview, latestCrawlRow] =
    await Promise.all([
      prisma.intel.findMany({
        where: windowWhere,
        select: {
          id: true,
          title: true,
          translatedZh: true,
          summary: true,
          dimension: true,
          envDimension: true,
          region: true,
          country: true,
          province: true,
          city: true,
          district: true,
          orgs: true,
          tags: true,
          riskScore: true,
          sourcePlatform: true,
          publishTime: true,
          crawlTime: true,
          vulnId: true,
          cvss: true,
          scope: true,
          confidence: true,
          sourceTier: true,
          eventNature: true,
          analysisSummary: true,
          impactSummary: true,
          actionAdvice: true,
          keyEvidence: true,
          domainHint: true,
          language: true,
        },
        orderBy: { publishTime: 'desc' },
      }),
      prisma.intel.count({ where: { ...baseWhere, riskScore: { gte: 70 }, publishTime: { gte: since30 } } }),
      prisma.intel.count({
        where:
          scope === 'all'
            ? { status: 'review', publishTime: { gte: since30 } }
            : { status: 'review', scope, publishTime: { gte: since30 } },
      }),
      prisma.intel.findFirst({
        where: windowWhere,
        orderBy: { crawlTime: 'desc' },
        select: { crawlTime: true },
      }),
    ])

  const dimensionCounts = new Map<string, number>()
  for (const dim of DIMENSIONS) dimensionCounts.set(dim.key, 0)
  const envDimensionCounts = new Map<string, number>()
  for (const env of ENV_DIMENSIONS) envDimensionCounts.set(env.key, 0)
  const domainHintCounts = new Map<string, number>()
  for (const d of DOMAIN_HINTS) domainHintCounts.set(d.key, 0)

  const countryCounts = new Map<string, number>()
  const provinceCounts = new Map<string, number>()
  const cityCounts = new Map<string, number>()
  const districtCounts = new Map<string, number>()
  const orgCounts = new Map<string, number>()
  const tagCounts = new Map<string, number>()
  const scopeCounts = { global: 0, domestic: 0, local: 0 }
  const riskBands = { critical: 0, high: 0, medium: 0 }
  const sources = new Set<string>()
  let riskTotal = 0
  let confidenceTotal = 0
  let confidenceCount = 0
  let last24h = 0
  const since24h = daysAgo(1)

  for (const row of intelRows) {
    dimensionCounts.set(row.dimension, (dimensionCounts.get(row.dimension) ?? 0) + 1)
    sources.add(row.sourcePlatform)
    riskTotal += row.riskScore
    if (row.confidence != null) {
      confidenceTotal += row.confidence
      confidenceCount += 1
    }
    if (row.publishTime >= since24h) last24h += 1
    if (row.riskScore >= 85) riskBands.critical += 1
    else if (row.riskScore >= 70) riskBands.high += 1
    else riskBands.medium += 1
    for (const envKey of asStringArray(row.envDimension)) {
      envDimensionCounts.set(envKey, (envDimensionCounts.get(envKey) ?? 0) + 1)
    }
    if (row.domainHint && domainHintCounts.has(row.domainHint)) {
      domainHintCounts.set(row.domainHint, (domainHintCounts.get(row.domainHint) ?? 0) + 1)
    }

    if (row.scope === 'global' || row.scope === 'domestic' || row.scope === 'local') {
      scopeCounts[row.scope] += 1
    }

    const country = normalizeCountryLabel(row.country)
    // 热力图只展示可指认国家中文名；ISO 代码已归一，避免 CN/中国 分列
    if (country && !NON_SPECIFIC_GEO.has(country)) {
      countryCounts.set(country, (countryCounts.get(country) ?? 0) + 1)
    }

    const province = normalizeGeoLabel(row.province)
    if (province && !NON_SPECIFIC_GEO.has(province) && !FORBIDDEN_GEO_LABELS.has(province)) {
      provinceCounts.set(province, (provinceCounts.get(province) ?? 0) + 1)
    }

    const city =
      normalizeGeoLabel(row.city) ||
      // 兼容尚未回填 city 的旧数据：region 仅在不是国家名时计入城市
      (normalizeGeoLabel(row.region) && normalizeGeoLabel(row.region) !== country
        ? normalizeGeoLabel(row.region)
        : null)
    if (city && !NON_SPECIFIC_GEO.has(city) && !FORBIDDEN_GEO_LABELS.has(city)) {
      cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1)
    }

    const district = normalizeGeoLabel(row.district)
    if (district && !NON_SPECIFIC_GEO.has(district)) {
      districtCounts.set(district, (districtCounts.get(district) ?? 0) + 1)
    }

    for (const org of asStringArray(row.orgs)) {
      orgCounts.set(org, (orgCounts.get(org) ?? 0) + 1)
    }
    for (const tag of asStringArray(row.tags)) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }

  // 30 日趋势按「入库日」(crawlTime) + 上海日历分桶，确保今日同步后当天有柱/点
  const trendMap = new Map<string, { count: number; highRisk: number }>()
  for (let i = 29; i >= 0; i -= 1) {
    const key = calendarDayKey(daysAgo(i))
    trendMap.set(key, { count: 0, highRisk: 0 })
  }
  for (const row of intelRows) {
    const key = calendarDayKey(row.crawlTime ?? row.publishTime)
    const bucket = trendMap.get(key)
    if (bucket) {
      bucket.count += 1
      if (row.riskScore >= 70) bucket.highRisk += 1
    }
  }

  // 时效衰减排序：riskScore 为主，同分区间内新事件在前，避免旧闻长期霸榜
  // 扣分随天数线性增长（每多 1 天 -0.5），30 天上限约 -15，不颠覆风险主导
  const nowTs = Date.now()
  const ranked = [...intelRows]
    .map((r) => {
      const ageDays = Math.max(0, (nowTs - r.publishTime.getTime()) / 86_400_000)
      return { r, effScore: r.riskScore - Math.min(30, ageDays) * 0.5 }
    })
    .sort((a, b) => b.effScore - a.effScore || b.r.publishTime.getTime() - a.r.publishTime.getTime())
    .map((x) => x.r)

  const hotOverseas = ranked.filter((r) => r.scope === 'global').slice(0, 10).map(toCard)
  const hotDomestic = ranked
    .filter((r) => r.scope === 'domestic' || r.scope === 'local')
    .slice(0, 10)
    .map(toCard)
  const focusIntel = ranked.slice(0, 18).map(toCard)

  const vulnBuzz = ranked
    .filter((r) => r.vulnId || (r.cvss ?? 0) >= 7)
    .slice(0, 8)
    .map(toCard)

  const securityFeed = ranked.filter(isSecurityRow).slice(0, 14).map(toCard)
  const policyFeed = ranked.filter(isPolicyRow).slice(0, 12).map(toCard)
  const industryFeed = ranked.filter(isIndustryRow).slice(0, 12).map(toCard)
  const researchFeed = ranked.filter(isResearchRow).slice(0, 12).map(toCard)
  const robotFeed = ranked.filter(isRobotRow).slice(0, 12).map(toCard)

  const total = Math.max(1, intelRows.length)
  const domainHintsHit = DOMAIN_HINTS.filter((d) => (domainHintCounts.get(d.key) ?? 0) > 0).length
  const domainTagged = intelRows.filter((r) => r.domainHint != null && r.domainHint !== '').length
  const nonZh = intelRows.filter((r) => r.language && r.language !== 'zh').length
  const t05 = domainHintCounts.get('T05') ?? 0
  const t06 = domainHintCounts.get('T06') ?? 0
  const coverage = {
    globalPct: Math.round((scopeCounts.global / total) * 100),
    domainHintsHit,
    domainTaggedPct: Math.round((domainTagged / total) * 100),
    nonZhPct: Math.round((nonZh / total) * 100),
    policyCount: ranked.filter(isPolicyRow).length,
    /** 与左下角十二类条形同口径：仅 domainHint T05+T06，不含关键词扩检 */
    robotCount: t05 + t06,
  }

  const publishedBrief = await prisma.situationReport.findFirst({
    where: { period: 'daily', audience: 'publicity', status: 'published' },
    orderBy: { periodStart: 'desc' },
  })
  const draftBrief =
    publishedBrief ??
    (await prisma.situationReport.findFirst({
      where: { period: 'daily', audience: 'publicity', status: 'draft' },
      orderBy: { periodStart: 'desc' },
    }))

  let todayBriefing: SituationTodayBriefing | null = null
  if (draftBrief) {
    const rawPoints = Array.isArray(draftBrief.points) ? draftBrief.points : []
    const snap =
      draftBrief.statsSnapshot && typeof draftBrief.statsSnapshot === 'object'
        ? (draftBrief.statsSnapshot as Record<string, unknown>)
        : null
    const topFocusRaw = Array.isArray(snap?.topFocus) ? snap.topFocus : []
    const trendFromSnap =
      typeof snap?.trendJudgment === 'string' ? snap.trendJudgment.trim() : ''
    const lead =
      (typeof draftBrief.lead === 'string' && draftBrief.lead.trim()) ||
      trendFromSnap ||
      null
    const envPillarsRaw = parseEnvPillars(snap?.envPillars)

    todayBriefing = {
      id: draftBrief.id,
      title: draftBrief.title,
      status: draftBrief.status,
      periodStart: draftBrief.periodStart.toISOString(),
      lead,
      topFocus: topFocusRaw.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 3),
      envPillars: envPillarsRaw,
      coverageNotes: draftBrief.coverageNotes,
      points: rawPoints.slice(0, 5).map((p, i) => {
        const row = p as Record<string, unknown>
        return {
          rank: typeof row.rank === 'number' ? row.rank : i + 1,
          title: String(row.title ?? ''),
          whatHappened: typeof row.whatHappened === 'string' ? row.whatHappened : undefined,
          whyRelevant: typeof row.whyRelevant === 'string' ? row.whyRelevant : undefined,
          impactWho: typeof row.impactWho === 'string' ? row.impactWho : undefined,
          advice: typeof row.advice === 'string' ? row.advice : undefined,
          envDimension: typeof row.envDimension === 'string' ? row.envDimension : undefined,
          scope: typeof row.scope === 'string' ? row.scope : undefined,
          riskScore: typeof row.riskScore === 'number' ? row.riskScore : undefined,
          sourceUrl: typeof row.sourceUrl === 'string' ? row.sourceUrl : undefined,
          intelIds: Array.isArray(row.intelIds) ? row.intelIds.map(String) : undefined,
        }
      }),
    }
  }

  return {
    scope,
    totalIntel: intelRows.length,
    highRisk,
    pendingReview,
    last24h,
    sourceCount: sources.size,
    averageRisk: intelRows.length > 0 ? Math.round(riskTotal / intelRows.length) : 0,
    averageConfidence:
      confidenceCount > 0 ? Math.round(confidenceTotal / confidenceCount) : null,
    latestPublishAt: intelRows[0]?.publishTime.toISOString() ?? null,
    latestCrawlAt: latestCrawlRow?.crawlTime.toISOString() ?? null,
    latestAt: intelRows[0]?.publishTime.toISOString() ?? null,
    scopeCounts,
    coverage,
    riskBands,
    dimensions: DIMENSIONS.map((d) => ({
      key: d.key,
      label: d.label,
      count: dimensionCounts.get(d.key) ?? 0,
    })),
    envDimensions: ENV_DIMENSIONS.map((d) => ({
      key: d.key,
      label: d.label,
      count: envDimensionCounts.get(d.key) ?? 0,
    })),
    domainHints: DOMAIN_HINTS.map((d) => ({
      key: d.key,
      label: d.label,
      count: domainHintCounts.get(d.key) ?? 0,
    })),
    countries: [...countryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count })),
    provinces: [...provinceCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count })),
    cities: [...cityCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count })),
    districts: [...districtCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count })),
    trend: [...trendMap.entries()].map(([date, v]) => ({ date, ...v })),
    hotOverseas,
    hotDomestic,
    focusIntel,
    securityFeed,
    policyFeed,
    industryFeed,
    researchFeed,
    robotFeed,
    topTags: [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count })),
    orgRanking: [...orgCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count })),
    vulnBuzz,
    todayBriefing,
  }
}

export interface BoardStats {
  openTickets: number
  overdueTickets: number
  avgHandleHours: number
  slaComplianceRate: number
  byLevel: Array<{ level: number; count: number }>
  byType: Array<{ type: string; count: number }>
  byStatus: Array<{ status: string; count: number }>
  recentLogs: Array<{
    id: string
    ticketNo: string
    nodeName: string
    action: string
    createdAt: string
  }>
  monthlyTrend: Array<{ month: string; created: number; closed: number }>
}

export async function getBoardStats(): Promise<BoardStats> {
  const now = new Date()
  const monthStartDate = monthStart()

  const [openTickets, overdueTickets, closedTickets, byLevel, byTypeRaw, byStatusRaw, recentLogs, monthTickets] =
    await Promise.all([
      prisma.ticket.count({ where: { status: { in: OPEN_STATUSES } } }),
      prisma.ticket.count({
        where: { status: { in: OPEN_STATUSES }, slaDeadline: { lt: now } },
      }),
      prisma.ticket.findMany({
        where: { status: 'closed', closedAt: { not: null } },
        select: { reportTime: true, closedAt: true, slaDeadline: true },
        take: 200,
        orderBy: { closedAt: 'desc' },
      }),
      prisma.ticket.groupBy({ by: ['eventLevel'], where: { status: { in: OPEN_STATUSES } }, _count: { id: true } }),
      prisma.ticket.groupBy({ by: ['eventTypeId'], where: { status: { in: OPEN_STATUSES } }, _count: { id: true } }),
      prisma.ticket.groupBy({ by: ['status'], _count: { id: true } }),
      prisma.ticketNodeLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 12,
        include: { ticket: { select: { ticketNo: true } } },
      }),
      prisma.ticket.findMany({
        where: { createdAt: { gte: daysAgo(180) } },
        select: { createdAt: true, closedAt: true, status: true },
      }),
    ])

  const typeNameMap = new Map(
    (await prisma.eventType.findMany({ select: { id: true, name: true } })).map((t) => [t.id, t.name]),
  )

  let totalHours = 0
  let slaMet = 0
  for (const t of closedTickets) {
    if (!t.closedAt) continue
    const hours = (t.closedAt.getTime() - t.reportTime.getTime()) / 3_600_000
    totalHours += hours
    if (t.slaDeadline && t.closedAt <= t.slaDeadline) slaMet += 1
  }
  const avgHandleHours = closedTickets.length > 0 ? Math.round((totalHours / closedTickets.length) * 10) / 10 : 0
  const slaComplianceRate =
    closedTickets.length > 0 ? Math.round((slaMet / closedTickets.length) * 1000) / 10 : 100

  const monthMap = new Map<string, { created: number; closed: number }>()
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    monthMap.set(key, { created: 0, closed: 0 })
  }
  for (const t of monthTickets) {
    const cKey = `${t.createdAt.getFullYear()}-${String(t.createdAt.getMonth() + 1).padStart(2, '0')}`
    const bucket = monthMap.get(cKey)
    if (bucket) bucket.created += 1
    if (t.closedAt) {
      const clKey = `${t.closedAt.getFullYear()}-${String(t.closedAt.getMonth() + 1).padStart(2, '0')}`
      const clBucket = monthMap.get(clKey)
      if (clBucket) clBucket.closed += 1
    }
  }

  return {
    openTickets,
    overdueTickets,
    avgHandleHours,
    slaComplianceRate,
    byLevel: byLevel.map((g) => ({ level: g.eventLevel, count: g._count.id })),
    byType: byTypeRaw.map((g) => ({
      type: typeNameMap.get(g.eventTypeId) ?? g.eventTypeId,
      count: g._count.id,
    })),
    byStatus: byStatusRaw.map((g) => ({ status: g.status, count: g._count.id })),
    recentLogs: recentLogs.map((log) => ({
      id: log.id,
      ticketNo: log.ticket.ticketNo,
      nodeName: log.nodeName,
      action: log.action,
      createdAt: log.createdAt.toISOString(),
    })),
    monthlyTrend: [...monthMap.entries()].map(([month, v]) => ({ month, ...v })),
  }
}

export { SCOPES, DIMENSIONS, ENV_DIMENSIONS }

