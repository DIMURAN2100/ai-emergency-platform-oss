import { NextResponse } from 'next/server'
import { getCurrentUser } from './auth'
import { canConfigure } from './rbac'
import type { SessionUser } from './session'

export async function requireConfigUser(): Promise<
  { user: SessionUser } | { error: NextResponse }
> {
  const user = await getCurrentUser()
  if (!user) {
    return { error: NextResponse.json({ ok: false, error: '未登录' }, { status: 401 }) }
  }
  if (!canConfigure(user.role)) {
    return {
      error: NextResponse.json({ ok: false, error: '无权限配置流程/表单（仅管理员）' }, { status: 403 }),
    }
  }
  return { user }
}
