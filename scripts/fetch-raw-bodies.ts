/**
 * Fetch article bodies for items in a raw intel JSON bundle.
 *
 *   npm run collect:bodies
 *   npm run collect:bodies -- --file data/intel-raw/xxx.json
 *   npm run collect:bodies -- --limit 5
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { enrichItemsWithBodies } from '../src/lib/fetch-article-body'

const OUT_DIR = join(process.cwd(), 'data', 'intel-raw')

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function latestRawFile(): string {
  const files = readdirSync(OUT_DIR)
    .filter((name) => name.endsWith('.json') && !name.startsWith('search-supplement_'))
    .sort()
  const latest = files.at(-1)
  if (!latest) throw new Error(`No raw JSON under ${OUT_DIR}`)
  return join(OUT_DIR, latest)
}

async function main() {
  const file = arg('file') ? join(process.cwd(), arg('file')!) : latestRawFile()
  const limit = arg('limit') ? Number(arg('limit')) : undefined
  const concurrency = Number(arg('concurrency') ?? 3)

  const bundle = JSON.parse(readFileSync(file, 'utf8')) as {
    items: Array<{ sourceUrl: string; title?: string; materialLinks?: string[]; rawBodyStatus?: string }>
    bodyFetch?: unknown
    [key: string]: unknown
  }

  if (!Array.isArray(bundle.items)) {
    throw new Error(`Invalid raw bundle (no items[]): ${file}`)
  }

  const targets = typeof limit === 'number' && Number.isFinite(limit) ? bundle.items.slice(0, limit) : bundle.items
  const skipAlreadyOk = process.argv.includes('--skip-ok')
  const toFetch = skipAlreadyOk
    ? targets.filter((item) => item.rawBodyStatus !== 'ok')
    : targets

  console.log(`Fetching bodies for ${toFetch.length}/${targets.length} items from ${file} (concurrency=${concurrency})`)

  const started = Date.now()
  const enriched = await enrichItemsWithBodies(toFetch, {
    concurrency,
    delayMs: 350,
    onProgress(done, total, url) {
      if (done === total || done % 5 === 0) {
        console.log(`  ${done}/${total} ${url.slice(0, 90)}`)
      }
    },
  })

  const byUrl = new Map(enriched.map((item) => [item.sourceUrl, item]))
  bundle.items = bundle.items.map((item) => byUrl.get(item.sourceUrl) ?? item)

  const ok = bundle.items.filter((item) => (item as { rawBodyStatus?: string }).rawBodyStatus === 'ok').length
  const failed = bundle.items.filter((item) => (item as { rawBodyStatus?: string }).rawBodyStatus === 'failed').length
  const skipped = bundle.items.length - ok - failed

  bundle.bodyFetch = {
    fetchedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    ok,
    failed,
    skipped,
    engine: 'fetch-raw-bodies',
  }

  writeFileSync(file, JSON.stringify(bundle, null, 2), 'utf8')
  console.log(`Wrote bodies back to ${file}`)
  console.log(`bodyFetch: ok=${ok} failed=${failed} other=${skipped}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
