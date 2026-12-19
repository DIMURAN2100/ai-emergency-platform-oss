/**
 * 将 data/intel-analyzed/*.json 推送到平台 /api/intel/ingest。
 *
 *   npm run ingest:analyzed -- --file data/intel-analyzed/xxx.json
 *   npm run ingest:analyzed -- --latest
 *   npm run ingest:analyzed -- --latest --strict   # 强制完整字段
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { normalizeAnalyzedBundle } from '../src/lib/intel-normalize'

function loadDotEnv() {
  const envPath = join(process.cwd(), '.env')
  if (!existsSync(envPath)) return
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const i = trimmed.indexOf('=')
    if (i < 1) continue
    const key = trimmed.slice(0, i).trim()
    let val = trimmed.slice(i + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = val
  }
}

const itemSchema = z.object({
  title: z.string(),
  translatedZh: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  /** 中文正文，≤5000 字 */
  content: z.string().max(5000).nullable().optional(),
  sourceUrl: z.string().url(),
  /** 材料链接列表 */
  materialLinks: z.array(z.string().url()).optional(),
  sourcePlatform: z.string(),
  publishTime: z.string(),
  language: z.enum(['zh', 'en']).optional(),
  scope: z.enum(['global', 'domestic', 'local']).optional(),
  geoDomestic: z.boolean().nullable().optional(),
  country: z.string().nullable().optional(),
  province: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  district: z.string().nullable().optional(),
  region: z.string().nullable().optional(),
  orgs: z.array(z.string()).optional(),
  dimension: z.enum(['risk_mgmt', 'model_dev', 'sys_deploy', 'app_runtime', 'industry']),
  envDimension: z.array(z.string()).optional(),
  cultureFacet: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  riskScore: z.number(),
  confidence: z.number().min(0).max(100).nullable().optional(),
  sourceTier: z
    .enum(['official', 'primary', 'mainstream', 'industry', 'community'])
    .nullable()
    .optional(),
  eventNature: z
    .enum(['incident', 'vulnerability', 'policy', 'research', 'industry'])
    .nullable()
    .optional(),
  vulnId: z.string().nullable().optional(),
  vulnIds: z.array(z.string()).optional(),
  vulnStatus: z.enum(['unknown', 'poc', 'exploited', 'patched']).nullable().optional(),
  affectedProducts: z.array(z.string()).optional(),
  cvss: z.number().nullable().optional(),
  dataChannel: z.enum(['public_crawl', 'opinion_api', 'vendor_feed', 'manual']).optional(),
  analysisSummary: z.string().nullable().optional(),
  analysisReason: z.string().nullable().optional(),
  impactSummary: z.string().nullable().optional(),
  /** 行动建议：演进后为多值数组，兼容旧版单字符串 */
  actionAdvice: z.array(z.string()).or(z.string()).nullable().optional(),
  keyEvidence: z.array(z.string()).optional(),
  eventClusterId: z.string().nullable().optional(),
  domainHint: z
    .enum(['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10', 'T11', 'T12'])
    .nullable()
    .optional(),
  publishTimeReliable: z.boolean().optional(),
})

function looksChinese(text: string | null | undefined): boolean {
  return Boolean(text && /[\u4e00-\u9fff]/.test(text))
}

/** 英文源缺 translatedZh 时，用分析摘要首句作中文标题兜底 */
function resolveTranslatedZh(item: z.infer<typeof itemSchema>): string | undefined {
  if (looksChinese(item.translatedZh)) return item.translatedZh!.trim()
  if (item.language === 'zh' && looksChinese(item.title)) return undefined
  const fromAnalysis = item.analysisSummary?.trim()
  if (!looksChinese(fromAnalysis)) return undefined
  const clause = fromAnalysis!.split(/[。！？\n]/)[0]?.trim() || fromAnalysis!
  if (clause.length <= 42) return clause
  const byComma = clause.split(/[，,；;]/)[0]?.trim()
  if (byComma && byComma.length >= 8 && byComma.length <= 42) return byComma
  return `${clause.slice(0, 40)}…`
}

function resolveSummary(item: z.infer<typeof itemSchema>): string | undefined {
  if (looksChinese(item.summary)) return item.summary!.trim()
  if (looksChinese(item.analysisSummary)) return item.analysisSummary!.trim()
  return item.summary?.trim() || undefined
}

function computeCoverage(items: Array<z.infer<typeof itemSchema>>) {
  const coverage = { global: 0, domestic: 0, local: 0 }
  for (const item of items) {
    if (item.scope === 'global' || item.scope === 'domestic' || item.scope === 'local') {
      coverage[item.scope] += 1
    }
  }
  return coverage
}

function hasChineseTag(tags: string[] | undefined): boolean {
  return Boolean(tags?.some((tag) => looksChinese(tag)))
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const hasFlag = (name: string) => process.argv.includes(`--${name}`)

const bundleSchema = z
  .object({
    /** 分析主体，如 cursor-automation/gpt-5.6 */
    analyzedBy: z.string().optional(),
    model: z.string().optional(),
    coverage: z
      .object({
        global: z.number().int().min(0),
        domestic: z.number().int().min(0),
        local: z.number().int().min(0),
      })
      .optional(),
    items: z.array(itemSchema).min(1),
  })
  .superRefine((bundle, context) => {
    const strict = hasFlag('strict')
    const actualCoverage = computeCoverage(bundle.items)
    const warnings: string[] = []

    bundle.items.forEach((item, index) => {
      const fail = (field: string, message: string) =>
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, field],
          message,
        })
      const softFail = (field: string, message: string) => {
        if (strict) fail(field, message)
        else warnings.push(`items[${index}].${field}: ${message}`)
      }

      const translatedZh = resolveTranslatedZh(item)
      const summary = resolveSummary(item)
      if (!translatedZh || !looksChinese(translatedZh)) {
        fail('translatedZh', '必须提供可用的中文标题（可用 analysisSummary 兜底）')
      }
      if (!summary || !looksChinese(summary)) {
        fail('summary', '必须提供中文摘要（可用 analysisSummary 兜底）')
      } else if (summary.length < 40) {
        softFail('summary', '中文摘要建议不少于 40 字')
      }
      const content = item.content?.trim() || ''
      if (!content || !looksChinese(content)) {
        softFail('content', '缺少中文正文（应从原文抓取并译为中文，≤5000字）')
      } else if (content.length > 5000) {
        fail('content', '中文正文不得超过 5000 字')
      } else if (content.length < 40) {
        softFail('content', '中文正文过短（原文本身很短可忽略；有较长 rawBody 时勿只写一两句）')
      }
      if (!item.materialLinks || item.materialLinks.length < 1) {
        softFail('materialLinks', '缺少材料链接列表（至少含 sourceUrl）')
      }
      if (!looksChinese(item.analysisSummary)) fail('analysisSummary', '必须提供中文研判结论')
      if (!looksChinese(item.analysisReason)) fail('analysisReason', '必须提供中文研判依据')
      if (!looksChinese(item.impactSummary)) {
        softFail('impactSummary', '缺少中文影响分析（大屏「影响」行依赖该字段；无则写「影响范围待确认」）')
      }
      if (!looksChinese(Array.isArray(item.actionAdvice) ? item.actionAdvice.join('') : item.actionAdvice)) softFail('actionAdvice', '缺少中文行动建议')
      if (!item.country?.trim()) softFail('country', '缺少精准提及地国家')
      if (item.country?.trim() === '中国') {
        if (!item.province?.trim()) softFail('province', '国内情报缺少精准提及地省份')
        if (!item.city?.trim()) softFail('city', '国内情报缺少精准提及地地市')
      }
      if (item.scope === 'local' && !item.district?.trim()) {
        softFail('district', '本市情报建议给出精准提及地区县（如 本区）')
      }
      if (!item.scope) fail('scope', '必须明确 global、domestic 或 local')
      if (!item.eventClusterId?.trim()) softFail('eventClusterId', '缺少事件聚类键 eventClusterId')
      if (item.confidence == null) softFail('confidence', '缺少研判置信度')
      if (!item.sourceTier) softFail('sourceTier', '缺少来源等级')
      if (!item.eventNature) softFail('eventNature', '缺少事件性质')
      if (!item.tags || item.tags.length < 2 || item.tags.length > 6 || !hasChineseTag(item.tags)) {
        fail('tags', '必须提供 2～6 个标签，且至少含 1 个中文标签')
      }
      if (!item.envDimension || item.envDimension.length < 1 || item.envDimension.length > 3) {
        fail('envDimension', '必须提供 1～3 个环境维度')
      }
      if (item.riskScore <= 35) fail('riskScore', '风险分不高于 35 的条目应在分析阶段剔除')
      if (!item.keyEvidence || item.keyEvidence.length < 1) {
        softFail('keyEvidence', '缺少关键证据')
      } else if (item.keyEvidence.length > 3) {
        softFail('keyEvidence', '关键证据建议不超过 3 条')
      }
    })

    if (bundle.coverage) {
      for (const scope of ['global', 'domestic', 'local'] as const) {
        if (bundle.coverage[scope] !== actualCoverage[scope]) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['coverage', scope],
            message: `声明 ${bundle.coverage[scope]} 与实际 ${actualCoverage[scope]} 不一致`,
          })
        }
      }
    } else {
      warnings.push(`coverage 缺失，已按条目推算：${JSON.stringify(actualCoverage)}`)
    }

    if (warnings.length > 0) {
      console.warn(`质量提醒（兼容模式，共 ${warnings.length} 项，可用 --strict 强制失败）：`)
      for (const warning of warnings.slice(0, 20)) console.warn(`  - ${warning}`)
      if (warnings.length > 20) console.warn(`  …另有 ${warnings.length - 20} 项`)
    }
  })

function resolveFile(): string {
  const file = arg('file')
  if (file) return file
  if (!hasFlag('latest')) {
    throw new Error('请指定 --file <path> 或 --latest')
  }
  const dir = join(process.cwd(), 'data', 'intel-analyzed')
  const files = readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .sort()
  if (files.length === 0) throw new Error(`${dir} 下没有 json 文件`)
  return join(dir, files[files.length - 1])
}

async function main() {
  loadDotEnv()
  const path = resolveFile()
  const raw = normalizeAnalyzedBundle(JSON.parse(readFileSync(path, 'utf8')))
  const bundle = bundleSchema.parse(raw)

  const endpoint = process.env.INGEST_ENDPOINT ?? 'http://localhost:3000/api/intel/ingest'
  const token = process.env.INGEST_TOKEN
  if (!token) throw new Error('缺少 INGEST_TOKEN')

  const analysisBatch = path.split(/[\\/]/).pop() ?? path
  const analyzedBy =
    bundle.analyzedBy || (bundle.model ? `cursor-automation/${bundle.model}` : 'cursor-automation')

  const items = bundle.items.map((item) => {
    const sourceUrl = item.sourceUrl
    const materialLinks = [...new Set([...(item.materialLinks ?? []), sourceUrl].filter(Boolean))]
    const content = item.content?.trim()
      ? item.content.trim().slice(0, 5000)
      : undefined
    return {
    title: item.title,
    translatedZh: resolveTranslatedZh(item),
    summary: resolveSummary(item),
    content,
    sourceUrl,
    materialLinks,
    sourcePlatform: item.sourcePlatform,
    publishTime: item.publishTime,
    language: item.language,
    scope: item.scope,
    country: item.country?.trim() || undefined,
    province: item.province?.trim() || undefined,
    city: item.city?.trim() || undefined,
    district: item.district?.trim() || undefined,
    region: item.region?.trim() || item.city?.trim() || item.province?.trim() || undefined,
    orgs: item.orgs?.filter(Boolean),
    dimension: item.dimension,
    envDimension: item.envDimension,
    cultureFacet: item.cultureFacet,
    tags: item.tags,
    riskScore: item.riskScore,
    confidence: item.confidence ?? undefined,
    sourceTier: item.sourceTier ?? undefined,
    eventNature: item.eventNature ?? undefined,
    analysisSummary: item.analysisSummary?.trim() || undefined,
    analysisReason: item.analysisReason?.trim() || undefined,
    impactSummary: item.impactSummary?.trim() || undefined,
    actionAdvice: Array.isArray(item.actionAdvice)
      ? item.actionAdvice.filter(Boolean).join('；')
      : item.actionAdvice?.trim() || undefined,
    keyEvidence: item.keyEvidence?.filter(Boolean).slice(0, 3),
    eventClusterId: item.eventClusterId?.trim() || undefined,
    domainHint: item.domainHint ?? undefined,
    analyzedBy,
    analysisBatch,
    publishTimeReliable: item.publishTimeReliable ?? undefined,
    vulnId: item.vulnId ?? undefined,
    vulnIds: item.vulnIds?.filter(Boolean),
    vulnStatus: item.vulnStatus ?? undefined,
    affectedProducts: item.affectedProducts?.filter(Boolean),
    cvss: item.cvss ?? undefined,
    dataChannel: item.dataChannel ?? 'public_crawl',
  }
  })

  console.log(`推送 ${items.length} 条 → ${endpoint}（来源 ${path}）`)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ channel: 'public_crawl', items }),
  })
  const text = await response.text()
  if (!response.ok) {
    console.error(text)
    process.exit(1)
  }
  console.log('推送成功：', text.slice(0, 500))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
