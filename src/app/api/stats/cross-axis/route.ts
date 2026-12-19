import { NextResponse } from 'next/server'
import { getCrossAxisStats } from '@/lib/cross-axis'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const scope = searchParams.get('scope') ?? 'all'
  const data = await getCrossAxisStats(scope === 'all' ? undefined : scope)
  return NextResponse.json({ ok: true, data })
}
