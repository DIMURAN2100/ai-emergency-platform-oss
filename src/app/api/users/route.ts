import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

/** 指派候选：可按 role 过滤 */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const role = searchParams.get('role')

  const users = await prisma.user.findMany({
    where: {
      active: true,
      ...(role ? { role } : {}),
    },
    orderBy: [{ role: 'asc' }, { displayName: 'asc' }],
    select: { id: true, username: true, displayName: true, role: true },
  })

  return NextResponse.json({ ok: true, items: users })
}
