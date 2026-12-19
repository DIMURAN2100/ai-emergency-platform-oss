import { NextResponse } from 'next/server'
import { getSituationStats } from '@/lib/stats'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const scope = searchParams.get('scope') ?? 'all'
  const valid = ['all', 'global', 'domestic', 'local']
  if (!valid.includes(scope)) {
    return NextResponse.json({ ok: false, error: '无效 scope' }, { status: 400 })
  }
  const stats = await getSituationStats(scope)
  return NextResponse.json({ ok: true, data: stats })
}
