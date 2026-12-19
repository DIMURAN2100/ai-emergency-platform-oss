import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getBoardStats } from '@/lib/stats'
import { DIMENSION_LABELS, LEVEL_LABELS, TICKET_STATUS_LABELS } from '@/lib/constants'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const format = searchParams.get('format') ?? 'json'

  const stats = await getBoardStats()
  const now = new Date()
  const monthLabel = `${now.getFullYear()}年${now.getMonth() + 1}月`

  const [tickets, intelCount, warnings] = await Promise.all([
    prisma.ticket.findMany({
      where: {
        createdAt: {
          gte: new Date(now.getFullYear(), now.getMonth(), 1),
        },
      },
      include: { eventType: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.intel.count({
      where: {
        publishTime: { gte: new Date(now.getFullYear(), now.getMonth(), 1) },
        status: { not: 'ignored' },
      },
    }),
    prisma.warning.count({
      where: { publishedAt: { gte: new Date(now.getFullYear(), now.getMonth(), 1) } },
    }),
  ])

  const report = {
    title: `AI（机器人）安全应急响应平台 · ${monthLabel}月报`,
    generatedAt: now.toISOString(),
    summary: {
      intelIngested: intelCount,
      warningsPublished: warnings,
      ticketsCreated: tickets.length,
      ticketsClosed: tickets.filter((t) => t.status === 'closed').length,
      openTickets: stats.openTickets,
      overdueTickets: stats.overdueTickets,
      avgHandleHours: stats.avgHandleHours,
      slaComplianceRate: stats.slaComplianceRate,
    },
    byType: stats.byType,
    byLevel: stats.byLevel.map((l) => ({ ...l, label: LEVEL_LABELS[l.level] ?? `${l.level}级` })),
    byStatus: stats.byStatus.map((s) => ({
      ...s,
      label: TICKET_STATUS_LABELS[s.status] ?? s.status,
    })),
    monthlyTrend: stats.monthlyTrend,
    recentTickets: tickets.slice(0, 20).map((t) => ({
      ticketNo: t.ticketNo,
      title: t.title,
      type: t.eventType.name,
      level: LEVEL_LABELS[t.eventLevel],
      status: TICKET_STATUS_LABELS[t.status] ?? t.status,
      enterprise: t.enterpriseName,
      createdAt: t.createdAt.toISOString(),
    })),
  }

  if (format === 'csv') {
    const lines = [
      '工单号,标题,事件类型,级别,状态,企业,创建时间',
      ...report.recentTickets.map(
        (t) =>
          `${t.ticketNo},"${t.title.replace(/"/g, '""')}",${t.type},${t.level},${t.status},"${t.enterprise.replace(/"/g, '""')}",${t.createdAt}`,
      ),
    ]
    return new NextResponse(lines.join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="monthly-report-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}.csv"`,
      },
    })
  }

  return NextResponse.json({ ok: true, report })
}
