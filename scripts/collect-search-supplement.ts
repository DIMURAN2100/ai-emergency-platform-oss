/**
 * 检索式补场景盲区（MiniMax mmx search）。
 * RSS 仍是权威底盘；本脚本只补充舆情/社会面/产业热点。
 *
 *   npm run collect:search
 *   npm run collect:search -- --dry-run
 *   npm run collect:search -- --max 18
 *
 * 输出：data/intel-raw/search-supplement_<stamp>.json
 * 失败（无 mmx / 额度不足）时写空包并 exit 0，不阻断 RSS 主链路。
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  expandAllQueries,
  type SearchQueryConfig,
} from '../src/lib/search-query-expand'
import { detectLanguage } from '../src/lib/translate'
import { inferScope, normalizeUrl } from '../src/lib/intel-tagging'

const OUT_DIR = join(process.cwd(), 'data', 'intel-raw')
const CONFIG_PATH = join(process.cwd(), 'config', 'intel-search-queries.json')

interface SearchRawItem {
  title: string
  summary?: string
  sourceUrl: string
  sourcePlatform: string
  publishTime: string
  publishTimeReliable: boolean
  language: 'zh' | 'en'
  scope: string
  dataChannel: 'opinion_api'
  queryId: string
  queryLabel: string
  searchQuery: string
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}
const hasFlag = (name: string) => process.argv.includes(`--${name}`)

function loadConfig(): SearchQueryConfig {
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as SearchQueryConfig
}

function extractMmxError(text: string): string | null {
  const messageMatch = /"message"\s*:\s*"([^"]+)"/.exec(text)
  if (messageMatch?.[1]) return messageMatch[1]
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } }
    if (parsed.error?.message) return parsed.error.message
  } catch {
    /* ignore */
  }
  return null
}

function runMmxSearch(q: string): unknown {
  const result = spawnSync(
    process.platform === 'win32' ? 'mmx.cmd' : 'mmx',
    ['search', 'query', '--q', q, '--output', 'json', '--quiet', '--non-interactive'],
    {
      encoding: 'utf8',
      shell: false,
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
    },
  )
  const stdout = (result.stdout || '').trim()
  const stderr = (result.stderr || '').trim()
  const blob = [stdout, stderr].filter(Boolean).join('\n')
  const apiError = extractMmxError(blob)
  if (apiError) throw new Error(apiError)

  if (!stdout) {
    throw new Error(stderr.slice(0, 240) || `mmx 无输出（exit ${result.status}）`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    throw new Error(`mmx 返回非 JSON：${stdout.slice(0, 200)}`)
  }
  return parsed
}

function pickResults(payload: unknown): Array<{ title: string; url: string; snippet?: string }> {
  const root = payload as Record<string, unknown>
  const candidates = [
    root.results,
    root.data,
    (root.data as Record<string, unknown> | undefined)?.results,
    root.items,
    (root.organic_results as unknown[] | undefined),
  ]
  for (const c of candidates) {
    if (!Array.isArray(c)) continue
    const out: Array<{ title: string; url: string; snippet?: string }> = []
    for (const row of c) {
      const r = row as Record<string, unknown>
      const title = String(r.title ?? r.name ?? '').trim()
      const url = String(r.url ?? r.link ?? r.href ?? '').trim()
      const snippet = String(r.snippet ?? r.summary ?? r.content ?? r.description ?? '').trim()
      if (!title || !url || !/^https?:\/\//i.test(url)) continue
      out.push({ title, url, snippet: snippet || undefined })
    }
    return out
  }
  return []
}

function inferScopeFromHint(
  hint: 'global' | 'domestic' | 'local',
  title: string,
  url: string,
): string {
  if (hint === 'local') return 'local'
  const text = `${title} ${url}`
  if (/本区|深圳/i.test(text)) return 'local'
  if (hint === 'domestic') return 'domestic'
  return inferScope(url, detectLanguage(title))
}

async function main() {
  const config = loadConfig()
  const maxItems = Number(arg('max') ?? config.defaults.maxSearchItems)
  const perQueryLimit = Number(arg('per-query') ?? config.defaults.perQueryLimit)
  const dryRun = hasFlag('dry-run')
  const generatedAt = new Date()

  const expanded = expandAllQueries(config, { maxCombosPerQuery: 5 })
  console.log(
    `检索式补盲：${expanded.length} 组表达式 → ${expanded.reduce((n, q) => n + q.searches.length, 0)} 条搜索串，上限 ${maxItems}`,
  )

  const collected: SearchRawItem[] = []
  const queryHealth: Array<{
    id: string
    searchQuery: string
    accepted: number
    error: string | null
  }> = []
  let hardFail: string | null = null

  outer: for (const group of expanded) {
    for (const searchQuery of group.searches) {
      if (collected.length >= maxItems) break outer
      try {
        const payload = runMmxSearch(searchQuery)
        const hits = pickResults(payload).slice(0, perQueryLimit)
        let accepted = 0
        for (const hit of hits) {
          if (collected.length >= maxItems) break
          const sourceUrl = normalizeUrl(hit.url)
          if (collected.some((item) => item.sourceUrl === sourceUrl)) continue
          const language = detectLanguage(hit.title) as 'zh' | 'en'
          collected.push({
            title: hit.title.slice(0, 480),
            summary: hit.snippet?.slice(0, 1500),
            sourceUrl,
            sourcePlatform: `WebSearch/${group.label}`,
            publishTime: generatedAt.toISOString(),
            publishTimeReliable: false,
            language,
            scope: inferScopeFromHint(group.scopeHint, hit.title, hit.url),
            dataChannel: 'opinion_api',
            queryId: group.id,
            queryLabel: group.label,
            searchQuery,
          })
          accepted += 1
        }
        queryHealth.push({ id: group.id, searchQuery, accepted, error: null })
        console.log(`  ✓ [${group.id}] ${searchQuery} → ${accepted}`)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        queryHealth.push({ id: group.id, searchQuery, accepted: 0, error: message })
        console.warn(`  ✗ [${group.id}] ${searchQuery}：${message}`)
        if (/用量上限|quota|未登录|auth|credentials|ENOENT|not found/i.test(message)) {
          hardFail = message
          break outer
        }
      }
    }
  }

  const byScope = collected.reduce(
    (acc, item) => {
      acc[item.scope] = (acc[item.scope] ?? 0) + 1
      return acc
    },
    {} as Record<string, number>,
  )

  const bundle = {
    schemaVersion: 1,
    stage: 'raw-search-supplement',
    channel: 'opinion_api',
    generatedAt: generatedAt.toISOString(),
    count: collected.length,
    byScope,
    hardFail,
    queryHealth,
    expandedQueries: expanded,
    items: collected,
  }

  if (dryRun) {
    console.log(JSON.stringify({ count: collected.length, byScope, hardFail, sample: collected.slice(0, 3) }, null, 2))
    return
  }

  mkdirSync(OUT_DIR, { recursive: true })
  const stamp = generatedAt.toISOString().replace(/[:.]/g, '-')
  const file = join(OUT_DIR, `search-supplement_${stamp}.json`)
  writeFileSync(file, JSON.stringify(bundle, null, 2), 'utf8')
  console.log(`已写入检索补盲包：${file}（${collected.length} 条）`)
  if (hardFail) {
    console.warn(`检索通道降级：${hardFail}（RSS 主链路不受影响）`)
  }
}

main().catch((e) => {
  console.error(e)
  // 不阻断：写空失败标记文件供主采集感知
  try {
    mkdirSync(OUT_DIR, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    writeFileSync(
      join(OUT_DIR, `search-supplement_${stamp}.json`),
      JSON.stringify(
        {
          schemaVersion: 1,
          stage: 'raw-search-supplement',
          channel: 'opinion_api',
          generatedAt: new Date().toISOString(),
          count: 0,
          byScope: {},
          hardFail: e instanceof Error ? e.message : String(e),
          items: [],
        },
        null,
        2,
      ),
      'utf8',
    )
  } catch {
    /* ignore */
  }
  process.exit(0)
})
