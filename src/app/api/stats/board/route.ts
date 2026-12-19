import { NextResponse } from 'next/server'
import { getBoardStats } from '@/lib/stats'

export async function GET() {
  const stats = await getBoardStats()
  return NextResponse.json({ ok: true, data: stats })
}
