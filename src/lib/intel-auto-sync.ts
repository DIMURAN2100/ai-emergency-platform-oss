/**
 * 本机自动同步：pull GitHub 分析包并 ingest。
 * 供 /api/intel/sync 与态势大屏轮询调用。
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const ROOT = process.cwd()
const STATE_PATH = join(ROOT, 'data', 'sync-state.json')
/** 默认最短同步间隔（毫秒） */
export const DEFAULT_SYNC_COOLDOWN_MS = 10 * 60 * 1000

export interface SyncState {
  lastAttemptAt: string | null
  lastSuccessAt: string | null
  lastMessage: string | null
  lastExitCode: number | null
  lastInserted?: number
  lastSkipped?: number
}

function readState(): SyncState {
  try {
    if (!existsSync(STATE_PATH)) {
      return {
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastMessage: null,
        lastExitCode: null,
      }
    }
    return JSON.parse(readFileSync(STATE_PATH, 'utf8')) as SyncState
  } catch {
    return {
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastMessage: null,
      lastExitCode: null,
    }
  }
}

function writeState(state: SyncState) {
  mkdirSync(join(ROOT, 'data'), { recursive: true })
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8')
}

export function getSyncState(): SyncState {
  return readState()
}

function parseIngestCounts(stdout: string): { inserted?: number; skipped?: number } {
  // 优先匹配 ingest JSON：{"ok":true,"inserted":25,"skipped":0,...}
  const jsonHit = stdout.match(
    /\{\s*"ok"\s*:\s*true[\s\S]*?"inserted"\s*:\s*(\d+)[\s\S]*?"skipped"\s*:\s*(\d+)/,
  )
  if (jsonHit) {
    return { inserted: Number(jsonHit[1]), skipped: Number(jsonHit[2]) }
  }
  const inserted = stdout.match(/"inserted"\s*:\s*(\d+)/i) ?? stdout.match(/inserted[=:\s]+(\d+)/i)
  const skipped = stdout.match(/"skipped"\s*:\s*(\d+)/i) ?? stdout.match(/skipped[=:\s]+(\d+)/i)
  return {
    inserted: inserted ? Number(inserted[1]) : undefined,
    skipped: skipped ? Number(skipped[1]) : undefined,
  }
}

export async function runIntelSync(opts?: {
  force?: boolean
  cooldownMs?: number
}): Promise<{
  ok: boolean
  skipped?: boolean
  message: string
  state: SyncState
  inserted?: number
  skippedCount?: number
}> {
  const cooldown = opts?.cooldownMs ?? DEFAULT_SYNC_COOLDOWN_MS
  const prev = readState()
  const now = Date.now()
  if (
    !opts?.force &&
    prev.lastSuccessAt &&
    now - new Date(prev.lastSuccessAt).getTime() < cooldown
  ) {
    return {
      ok: true,
      skipped: true,
      message: `距上次成功同步不足 ${Math.round(cooldown / 60000)} 分钟，已跳过`,
      state: prev,
    }
  }

  const attemptAt = new Date().toISOString()
  // 避免 Windows 上 execFile('npx.cmd') 触发 Node CVE-2024-27980 的 spawn EINVAL
  const tsxCli = join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs')
  if (!existsSync(tsxCli)) {
    const state: SyncState = {
      lastAttemptAt: attemptAt,
      lastSuccessAt: prev.lastSuccessAt,
      lastMessage: `找不到 tsx CLI：${tsxCli}`,
      lastExitCode: 1,
    }
    writeState(state)
    return { ok: false, message: state.lastMessage ?? 'sync 失败', state }
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [tsxCli, 'scripts/sync-intel-from-github.ts'],
      {
        cwd: ROOT,
        timeout: 180_000,
        maxBuffer: 8 * 1024 * 1024,
        env: process.env,
        windowsHide: true,
      },
    )
    const out = `${stdout}\n${stderr}`
    const counts = parseIngestCounts(out)
    const state: SyncState = {
      lastAttemptAt: attemptAt,
      lastSuccessAt: new Date().toISOString(),
      lastMessage: 'sync:intel 成功',
      lastExitCode: 0,
      lastInserted: counts.inserted,
      lastSkipped: counts.skipped,
    }
    writeState(state)
    return {
      ok: true,
      message: state.lastMessage ?? 'sync:intel 成功',
      state,
      inserted: counts.inserted,
      skippedCount: counts.skipped,
    }
  } catch (error) {
    const err = error as { code?: number; stdout?: string; stderr?: string; message?: string }
    const message = err.stderr?.slice(-500) || err.message || 'sync 失败'
    const state: SyncState = {
      lastAttemptAt: attemptAt,
      lastSuccessAt: prev.lastSuccessAt,
      lastMessage: message,
      lastExitCode: typeof err.code === 'number' ? err.code : 1,
    }
    writeState(state)
    return { ok: false, message, state }
  }
}
