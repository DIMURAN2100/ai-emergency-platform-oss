import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  try {
    const [intel, tickets] = await Promise.all([prisma.intel.count(), prisma.ticket.count()])
    return NextResponse.json({ ok: true, intel, tickets, time: new Date().toISOString() })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : '未知错误' },
      { status: 500 },
    )
  }
}
