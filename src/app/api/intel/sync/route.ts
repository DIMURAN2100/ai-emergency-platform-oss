import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getSyncState, runIntelSync } from '@/lib/intel-auto-sync'
import { canTriggerIntelSync } from '@/lib/rbac'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

/** 查询最近同步状态 */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
  return NextResponse.json({ ok: true, state: getSyncState() })
}

/**
 * 触发本机 sync:intel（git pull + ingest）。
 * body: { force?: boolean } — force 忽略冷却时间（仅 admin）
 */
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
  if (!canTriggerIntelSync(user.role)) {
    return NextResponse.json(
      { ok: false, error: '仅值班员或管理员可触发情报同步' },
      { status: 403 },
    )
  }

  if (process.env.AUTO_SYNC_ENABLED === '0' || process.env.AUTO_SYNC_ENABLED === 'false') {
    return NextResponse.json({ ok: false, error: 'AUTO_SYNC_ENABLED 已关闭' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const force = Boolean((body as { force?: boolean }).force)
  if (force && user.role !== 'admin') {
    return NextResponse.json(
      { ok: false, error: '强制同步仅管理员可用' },
      { status: 403 },
    )
  }

  const result = await runIntelSync({ force })
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.message, state: result.state },
      { status: 500 },
    )
  }

  return NextResponse.json({
    ok: true,
    skipped: result.skipped ?? false,
    message: result.message,
    inserted: result.inserted,
    skippedCount: result.skippedCount,
    state: result.state,
  })
}
