import { prisma } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { Panel, formatDateTime } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function AuditAdminPage() {
  await requireRole('admin', 'auditor')
  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { actor: { select: { displayName: true, username: true } } },
  })

  return (
    <Panel title={`审计日志 · 最近 ${logs.length} 条`} bodyClassName="p-0">
      <table className="data-table">
        <thead>
          <tr>
            <th>时间</th>
            <th>操作人</th>
            <th>动作</th>
            <th>对象</th>
            <th>对象ID</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => (
            <tr key={log.id}>
              <td className="whitespace-nowrap text-[11px] text-ink-soft">{formatDateTime(log.createdAt)}</td>
              <td className="text-[12px]">{log.actor?.displayName ?? '系统'}</td>
              <td className="font-mono text-[11px]">{log.action}</td>
              <td className="text-[12px]">{log.target}</td>
              <td className="max-w-[120px] truncate font-mono text-[10px] text-ink-soft">{log.targetId ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
