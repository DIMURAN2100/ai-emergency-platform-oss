import { prisma } from './db'
import { asStringArray } from './json-utils'
import {
  CULTURE_FACETS,
  DIMENSIONS,
  EVENT_NATURES,
  RISK_SCORE_THRESHOLD,
} from './constants'

/** 高风险分界（纳入窗口阈值之上，用于五维分栏「高风险」占比） */
const HIGH_RISK_SCORE = 70

export interface DimensionTopItem {
  id: string
  title: string
  riskScore: number
  eventNature: string | null
}

export interface DimensionBucket {
  key: string
  label: string
  count: number
  highRiskCount: number
  topItems: DimensionTopItem[]
}

/** 人工智能安全治理五维 × 事件性质 */
export interface CrossAxisStats {
  total: number
  tagged: number
  untagged: number
  dimensionTotals: DimensionBucket[]
  natureTotals: Array<{ key: string; label: string; count: number }>
  matrix: Array<{
    dimensionKey: string
    dimensionLabel: string
    natureKey: string
    natureLabel: string
    count: number
  }>
  topCells: Array<{
    dimensionKey: string
    dimensionLabel: string
    natureKey: string
    natureLabel: string
    count: number
  }>
}

export interface PolicyTopicStats {
  total: number
  domestic: number
  global: number
  timeline: Array<{
    id: string
    title: string
    scope: string
    region: string | null
    publishTime: string
    riskScore: number
    sourcePlatform: string
    tags: string[]
    envDimension: string[]
  }>
  byRegion: Array<{ name: string; count: number }>
  cultureFacets: Array<{ key: string; label: string; count: number }>
}

function intelMatchesEnv(envJson: unknown, envKey: string): boolean {
  return asStringArray(envJson).includes(envKey)
}

export async function getCrossAxisStats(scope?: string): Promise<CrossAxisStats> {
  const where = {
    status: { not: 'ignored' as const },
    riskScore: { gte: RISK_SCORE_THRESHOLD },
    ...(scope && scope !== 'all' ? { scope } : {}),
  }

  const rows = await prisma.intel.findMany({
    where,
    select: {
      id: true,
      title: true,
      translatedZh: true,
      dimension: true,
      eventNature: true,
      riskScore: true,
    },
    orderBy: [{ riskScore: 'desc' }, { publishTime: 'desc' }],
  })

  const dimCounts = new Map<string, number>()
  const dimHighRisk = new Map<string, number>()
  const dimTops = new Map<string, DimensionTopItem[]>()
  const natureTotals = new Map<string, number>()
  const cellMap = new Map<string, number>()

  for (const d of DIMENSIONS) {
    dimCounts.set(d.key, 0)
    dimHighRisk.set(d.key, 0)
    dimTops.set(d.key, [])
  }
  for (const n of EVENT_NATURES) natureTotals.set(n.key, 0)

  let tagged = 0
  for (const row of rows) {
    const dimensionKey =
      row.dimension && dimCounts.has(row.dimension) ? row.dimension : null
    const natureKey =
      row.eventNature && natureTotals.has(row.eventNature) ? row.eventNature : null

    if (dimensionKey) {
      tagged += 1
      dimCounts.set(dimensionKey, (dimCounts.get(dimensionKey) ?? 0) + 1)
      if (row.riskScore >= HIGH_RISK_SCORE) {
        dimHighRisk.set(dimensionKey, (dimHighRisk.get(dimensionKey) ?? 0) + 1)
      }
      const tops = dimTops.get(dimensionKey)!
      if (tops.length < 5) {
        tops.push({
          id: row.id,
          title: (row.translatedZh ?? row.title).slice(0, 120),
          riskScore: row.riskScore,
          eventNature: row.eventNature,
        })
      }
    }
    if (natureKey) {
      natureTotals.set(natureKey, (natureTotals.get(natureKey) ?? 0) + 1)
    }
    if (dimensionKey && natureKey) {
      const id = `${dimensionKey}:${natureKey}`
      cellMap.set(id, (cellMap.get(id) ?? 0) + 1)
    }
  }

  const matrix = [...cellMap.entries()].map(([id, count]) => {
    const [dimensionKey, natureKey] = id.split(':')
    const dimension = DIMENSIONS.find((d) => d.key === dimensionKey)!
    const nature = EVENT_NATURES.find((n) => n.key === natureKey)!
    return {
      dimensionKey,
      dimensionLabel: dimension.label,
      natureKey,
      natureLabel: nature.label,
      count,
    }
  })

  return {
    total: rows.length,
    tagged,
    untagged: rows.length - tagged,
    dimensionTotals: DIMENSIONS.map((d) => ({
      key: d.key,
      label: d.label,
      count: dimCounts.get(d.key) ?? 0,
      highRiskCount: dimHighRisk.get(d.key) ?? 0,
      topItems: dimTops.get(d.key) ?? [],
    })),
    natureTotals: EVENT_NATURES.map((n) => ({
      key: n.key,
      label: n.label,
      count: natureTotals.get(n.key) ?? 0,
    })),
    matrix,
    topCells: [...matrix].sort((a, b) => b.count - a.count).slice(0, 8),
  }
}

export async function getPolicyTopicStats(scope?: string): Promise<PolicyTopicStats> {
  const where = {
    status: { not: 'ignored' as const },
    riskScore: { gte: RISK_SCORE_THRESHOLD },
    ...(scope && scope !== 'all' ? { scope } : {}),
  }

  const rows = await prisma.intel.findMany({
    where,
    orderBy: { publishTime: 'desc' },
    select: {
      id: true,
      title: true,
      translatedZh: true,
      scope: true,
      region: true,
      publishTime: true,
      riskScore: true,
      sourcePlatform: true,
      tags: true,
      envDimension: true,
      cultureFacet: true,
      eventNature: true,
      domainHint: true,
    },
  })

  const policyRows = rows.filter(
    (r) =>
      r.eventNature === 'policy' ||
      intelMatchesEnv(r.envDimension, 'policy_env') ||
      asStringArray(r.tags).some((t) => t.includes('监管') || t.includes('合规') || t.includes('政策')),
  )

  const regionCounts = new Map<string, number>()
  const facetCounts = new Map<string, number>()
  for (const f of CULTURE_FACETS) facetCounts.set(f.key, 0)

  for (const row of policyRows) {
    const name = row.region ?? '未知'
    regionCounts.set(name, (regionCounts.get(name) ?? 0) + 1)
    for (const facet of asStringArray(row.cultureFacet)) {
      facetCounts.set(facet, (facetCounts.get(facet) ?? 0) + 1)
    }
  }

  return {
    total: policyRows.length,
    domestic: policyRows.filter((r) => r.scope === 'domestic').length,
    global: policyRows.filter((r) => r.scope === 'global').length,
    timeline: policyRows.slice(0, 40).map((r) => ({
      id: r.id,
      title: r.translatedZh ?? r.title,
      scope: r.scope,
      region: r.region,
      publishTime: r.publishTime.toISOString(),
      riskScore: r.riskScore,
      sourcePlatform: r.sourcePlatform,
      tags: asStringArray(r.tags),
      envDimension: asStringArray(r.envDimension),
    })),
    byRegion: [...regionCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count })),
    cultureFacets: CULTURE_FACETS.map((f) => ({
      key: f.key,
      label: f.label,
      count: facetCounts.get(f.key) ?? 0,
    })),
  }
}

export function filterIntelByEnv<T extends { envDimension: unknown }>(
  items: T[],
  envKey: string | null | undefined,
): T[] {
  if (!envKey) return items
  return items.filter((item) => intelMatchesEnv(item.envDimension, envKey))
}
