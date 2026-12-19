import { prisma } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { ROLE_LABELS } from '@/lib/rbac'
import { Panel } from '@/components/ui'
import { asStringArray } from '@/lib/db'

export const dynamic = 'force-dynamic'

export default async function UsersAdminPage() {
  await requireRole('admin')
  const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } })

  return (
    <Panel title={`用户与角色 · ${users.length} 人`} bodyClassName="p-0">
      <table className="data-table">
        <thead>
          <tr>
            <th>账号</th>
            <th>姓名</th>
            <th>角色</th>
            <th>专业领域</th>
            <th>电话</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td className="font-mono text-[12px]">{u.username}</td>
              <td>{u.displayName}</td>
              <td className="text-[12px]">{ROLE_LABELS[u.role as keyof typeof ROLE_LABELS] ?? u.role}</td>
              <td className="max-w-[200px] truncate text-[11px] text-ink-soft">
                {asStringArray(u.expertise).join('、') || '—'}
              </td>
              <td className="text-[12px]">{u.phone ?? '—'}</td>
              <td>{u.active ? '正常' : '停用'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-line p-3 text-[11px] text-ink-soft">
        演示环境统一密码：<code className="font-mono">demo1234</code>
      </div>
    </Panel>
  )
}
