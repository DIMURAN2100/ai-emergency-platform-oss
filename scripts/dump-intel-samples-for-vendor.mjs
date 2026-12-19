/**
 * Dump 15 real intel rows for vendor Excel sample sheet.
 *   node scripts/dump-intel-samples-for-vendor.mjs
 */
import { DatabaseSync } from 'node:sqlite'
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const db = new DatabaseSync(join(root, 'prisma', 'dev.db'))

function parseJson(value, fallback) {
  if (value == null || value === '') return fallback
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function asIso(value) {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString()
}

const rows = db
  .prepare(
    `
  SELECT * FROM Intel
  ORDER BY riskScore DESC, publishTime DESC
  LIMIT 15
`,
  )
  .all()

const samples = rows.map((row) => ({
  title: row.title ?? '',
  translatedZh: row.translatedZh ?? '',
  summary: row.summary ?? '',
  content: row.content ?? '',
  sourceUrl: row.sourceUrl ?? '',
  materialLinks: JSON.stringify(parseJson(row.materialLinks, row.sourceUrl ? [row.sourceUrl] : [])),
  sourcePlatform: row.sourcePlatform ?? '',
  publishTime: asIso(row.publishTime),
  publishTimeReliable: row.publishTimeReliable === 1 || row.publishTimeReliable === true,
  language: row.language ?? 'zh',
  scope: row.scope ?? '',
  geoDomestic:
    row.geoDomestic === null || row.geoDomestic === undefined
      ? null
      : Boolean(row.geoDomestic),
  country: row.country ?? '',
  province: row.province ?? '',
  city: row.city ?? '',
  district: row.district ?? '',
  region: row.region ?? '',
  orgs: JSON.stringify(parseJson(row.orgs, [])),
  dimension: row.dimension ?? '',
  envDimension: JSON.stringify(parseJson(row.envDimension, [])),
  cultureFacet: JSON.stringify(parseJson(row.cultureFacet, [])),
  tags: JSON.stringify(parseJson(row.tags, [])),
  eventNature: row.eventNature ?? '',
  domainHint: row.domainHint ?? '',
  eventClusterId: row.eventClusterId ?? '',
  riskScore: row.riskScore ?? 0,
  confidence: row.confidence ?? '',
  sourceTier: row.sourceTier ?? '',
  dataChannel: row.dataChannel ?? 'vendor_feed',
  analysisSummary: row.analysisSummary ?? '',
  analysisReason: row.analysisReason ?? '',
  impactSummary: row.impactSummary ?? '',
  actionAdvice: row.actionAdvice ?? '',
  keyEvidence: JSON.stringify(parseJson(row.keyEvidence, [])),
  vulnId: row.vulnId ?? '',
  vulnIds: JSON.stringify(parseJson(row.vulnIds, [])),
  vulnStatus: row.vulnStatus ?? '',
  affectedProducts: JSON.stringify(parseJson(row.affectedProducts, [])),
  cvss: row.cvss ?? '',
  analyzedBy: row.analyzedBy ?? '',
  analysisBatch: row.analysisBatch ?? '',
}))

const out = join(root, 'docs', 'intel-samples-from-db.json')
writeFileSync(
  out,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      count: samples.length,
      note: '从本机情报库抽取，供数据服务公司字段对齐样例；非虚构',
      items: samples,
    },
    null,
    2,
  ),
  'utf8',
)

console.log(`Wrote ${samples.length} samples → ${out}`)
for (const s of samples) {
  console.log(`- [${s.riskScore}] ${(s.translatedZh || s.title).slice(0, 48)} | content=${(s.content || '').length}`)
}
db.close()
