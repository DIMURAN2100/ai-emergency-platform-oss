/**
 * 本机同步：从 GitHub main 上的「情报分析总库」只拉取最新分析包并导入平台。
 *
 *   npm run sync:intel
 *
 * 约定：
 * - 总库路径：main 分支 `data/intel-analyzed/`（持续追加历史包）
 * - 指针文件：`data/intel-analyzed/LATEST`（JSON，指向当前最新 basename）
 * - 已存在于本地的最新包不再重复下载
 *
 * 可选：`npm run sync:intel -- --legacy-scan` 扫 cursor/ai-* 分支（仅排障用）
 */

import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const ANALYZED_DIR = join(ROOT, 'data', 'intel-analyzed')
const REPO = 'DIMURAN2100/ai-emergency-platform'
const LIBRARY_REF = 'main'
const LATEST_NAME = 'LATEST'

type LatestPointer = {
  basename: string
  json: string
  md?: string
  generatedAt?: string
}

function loadDotEnv() {
  const envPath = join(ROOT, '.env')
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

function run(cmd: string) {
  console.log(`> ${cmd}`)
  execSync(cmd, { stdio: 'inherit' })
}

function hasFlag(name: string) {
  return process.argv.includes(`--${name}`)
}

function localJsonNames(): string[] {
  if (!existsSync(ANALYZED_DIR)) return []
  return readdirSync(ANALYZED_DIR)
    .filter((n) => n.endsWith('.json') && n !== `${LATEST_NAME}.json`)
    .sort()
}

function latestLocalJson(): string | null {
  const files = localJsonNames()
  if (files.length === 0) return null
  return join(ANALYZED_DIR, files[files.length - 1])
}

function tryGitPull(): boolean {
  try {
    run('git pull --rebase --autostash')
    return true
  } catch {
    try {
      console.warn('git pull --rebase 失败，尝试普通 git pull…')
      run('git pull')
      return true
    } catch {
      console.warn('git pull 失败，将改用 gh 从 main 总库下载。')
      return false
    }
  }
}

function ghJson<T>(pathAndQuery: string): T {
  const out = execSync(`gh api ${pathAndQuery}`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return JSON.parse(out) as T
}

async function downloadUrl(url: string, dest: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`下载失败 ${res.status}: ${url}`)
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
}

type GhEntry = { name: string; download_url: string | null; type: string }

function listAnalyzedOnRef(ref: string): GhEntry[] {
  return ghJson<GhEntry[]>(
    `repos/${REPO}/contents/data/intel-analyzed?ref=${encodeURIComponent(ref)}`,
  ).filter((e) => e.type === 'file' && e.download_url)
}

function parseLatestPointer(raw: string): LatestPointer | null {
  try {
    const data = JSON.parse(raw) as LatestPointer
    if (!data?.json && data?.basename) {
      data.json = `${data.basename}.json`
    }
    if (!data?.json) return null
    if (!data.basename) data.basename = data.json.replace(/\.json$/i, '')
    if (!data.md) data.md = `${data.basename}.md`
    return data
  } catch {
    return null
  }
}

async function resolveLatestFromLibrary(): Promise<LatestPointer> {
  const entries = listAnalyzedOnRef(LIBRARY_REF)
  const latestEntry = entries.find((e) => e.name === LATEST_NAME || e.name === `${LATEST_NAME}.json`)
  if (latestEntry?.download_url) {
    const res = await fetch(latestEntry.download_url)
    if (res.ok) {
      const pointer = parseLatestPointer(await res.text())
      if (pointer) {
        console.log(`总库指针 LATEST → ${pointer.json}`)
        return pointer
      }
    }
  }

  const jsons = entries
    .map((e) => e.name)
    .filter((n) => n.endsWith('.json') && n !== `${LATEST_NAME}.json`)
    .sort()
  if (jsons.length === 0) {
    throw new Error(
      `GitHub ${LIBRARY_REF} 的 data/intel-analyzed/ 尚无分析包。请确认 Automation 已推送到 main 总库。`,
    )
  }
  const json = jsons[jsons.length - 1]
  const basename = json.replace(/\.json$/i, '')
  console.log(`总库无 LATEST 指针，按文件名取最新：${json}`)
  return { basename, json, md: `${basename}.md` }
}

async function ensureLatestDownloaded(pointer: LatestPointer): Promise<string> {
  mkdirSync(ANALYZED_DIR, { recursive: true })
  const destJson = join(ANALYZED_DIR, pointer.json)
  const destMd = join(ANALYZED_DIR, pointer.md ?? `${pointer.basename}.md`)
  const destLatest = join(ANALYZED_DIR, LATEST_NAME)

  writeFileSync(destLatest, `${JSON.stringify(pointer, null, 2)}\n`, 'utf8')

  if (existsSync(destJson)) {
    console.log(`本地已有最新包，跳过下载：${pointer.json}`)
    return destJson
  }

  const entries = listAnalyzedOnRef(LIBRARY_REF)
  const jsonEntry = entries.find((e) => e.name === pointer.json)
  if (!jsonEntry?.download_url) {
    throw new Error(`总库缺少 ${pointer.json}（ref=${LIBRARY_REF}）`)
  }

  console.log(`下载最新分析包：${pointer.json}`)
  await downloadUrl(jsonEntry.download_url, destJson)

  const mdName = pointer.md ?? `${pointer.basename}.md`
  const mdEntry = entries.find((e) => e.name === mdName)
  if (mdEntry?.download_url) {
    await downloadUrl(mdEntry.download_url, destMd)
    console.log(`  ✓ ${mdName}`)
  }

  return destJson
}

/** 排障：扫 Automation 临时分支，只取全局最新一个包名对应文件（仍不批量入库历史） */
async function legacyFetchNewestAcrossBranches(): Promise<string> {
  mkdirSync(ANALYZED_DIR, { recursive: true })
  type Branch = { name: string }
  const branches = ghJson<Branch[]>(`repos/${REPO}/branches?per_page=100`)
    .map((b) => b.name)
    .filter((n) => n === 'main' || n.startsWith('cursor/ai-'))

  const ordered = [
    ...branches.filter((n) => n.startsWith('cursor/ai-')).sort().reverse(),
    ...branches.filter((n) => n === 'main'),
  ]

  let bestName = ''
  let bestUrl = ''
  let bestMdUrl: string | null = null

  for (const ref of ordered) {
    let analyzed: GhEntry[]
    try {
      analyzed = listAnalyzedOnRef(ref)
    } catch {
      continue
    }
    for (const file of analyzed) {
      if (!file.name.endsWith('.json') || file.name === `${LATEST_NAME}.json`) continue
      if (file.name > bestName && file.download_url) {
        bestName = file.name
        bestUrl = file.download_url
        const base = file.name.replace(/\.json$/i, '')
        bestMdUrl = analyzed.find((e) => e.name === `${base}.md`)?.download_url ?? null
      }
    }
  }

  if (!bestUrl || !bestName) {
    throw new Error('legacy-scan 未找到任何分析包')
  }

  const dest = join(ANALYZED_DIR, bestName)
  if (existsSync(dest)) {
    console.log(`本地已有 ${bestName}，跳过下载`)
    return dest
  }
  console.log(`legacy-scan 下载最新：${bestName}`)
  await downloadUrl(bestUrl, dest)
  if (bestMdUrl) {
    const md = bestName.replace(/\.json$/i, '.md')
    await downloadUrl(bestMdUrl, join(ANALYZED_DIR, md))
  }
  return dest
}

async function main() {
  loadDotEnv()

  try {
    execSync('git rev-parse --is-inside-work-tree', { stdio: 'pipe' })
  } catch {
    console.error('当前目录不是 git 仓库。')
    process.exit(1)
  }

  console.log('1/3 拉取远程 main…')
  tryGitPull()

  let file: string | null = null
  const legacy = hasFlag('legacy-scan')

  try {
    execSync('gh auth status', { stdio: 'pipe' })
    if (legacy) {
      console.log('使用 --legacy-scan：从临时分支取全局最新包（排障）…')
      file = await legacyFetchNewestAcrossBranches()
    } else {
      console.log(`从 GitHub ${LIBRARY_REF} 情报分析总库解析最新包…`)
      try {
        const pointer = await resolveLatestFromLibrary()
        file = await ensureLatestDownloaded(pointer)
      } catch (libraryError) {
        // 过渡期：Automation 尚未把包推入 main 时，回退扫 cursor/ai-* 取最新一份
        console.warn(
          `main 总库暂不可用（${libraryError instanceof Error ? libraryError.message : libraryError}），回退 legacy-scan…`,
        )
        file = await legacyFetchNewestAcrossBranches()
      }
    }
  } catch (error) {
    file = latestLocalJson()
    if (!file) {
      console.error('需要 GitHub CLI 已登录：gh auth login；且远程需有分析包。')
      console.error(error)
      process.exit(1)
    }
    console.warn('未能从远程更新，继续使用本地最新分析包。')
  }

  if (!file) {
    console.error('data/intel-analyzed/ 下没有可用 json。')
    process.exit(1)
  }

  console.log(`2/3 使用分析包：${file}`)
  console.log('3/3 导入本地平台…')
  run(`npx tsx scripts/ingest-analyzed.ts --file "${file}"`)
  console.log('完成。打开 http://localhost:3000/intel 查看情报库。')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
