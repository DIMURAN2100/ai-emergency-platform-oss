'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import type { Role } from '@/lib/session'
import { canAccess, type Section } from '@/lib/rbac'

interface NavItem {
  href: string
  label: string
  section: Section
  exact?: boolean
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const GROUPS: NavGroup[] = [
  {
    title: '总览',
    items: [{ href: '/', label: '工作台', section: 'workbench', exact: true }],
  },
  {
    title: '态势感知',
    items: [
      { href: '/situation', label: '全网态势大屏', section: 'situation' },
      { href: '/analysis/cross', label: '治理五维分析', section: 'situation' },
      { href: '/topics/policy', label: '政策合规专题', section: 'situation' },
      { href: '/briefings', label: '宣贯简报（日周月）', section: 'report' },
      { href: '/intel', label: '情报库', section: 'intel' },
      { href: '/warnings', label: '预警中心', section: 'intel' },
    ],
  },
  {
    title: '应急处置',
    items: [
      { href: '/tickets/new', label: '新建工单', section: 'tickets' },
      { href: '/tickets/todo', label: '我的待办', section: 'tickets' },
      { href: '/tickets', label: '工单列表', section: 'tickets', exact: true },
      { href: '/board', label: '协调处置大屏', section: 'board' },
      { href: '/reports', label: '运营统计报表', section: 'report' },
    ],
  },
  {
    title: '系统管理',
    items: [
      { href: '/admin/event-types', label: '事件类型', section: 'admin' },
      { href: '/admin/forms', label: '表单配置', section: 'admin' },
      { href: '/admin/flows', label: '应急流程', section: 'admin' },
      { href: '/admin/sources', label: '监控目标（源/企业/检索）', section: 'admin' },
      { href: '/admin/users', label: '用户与角色', section: 'admin' },
      { href: '/admin/audit', label: '审计日志', section: 'audit' },
    ],
  },
]

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}

function groupActive(pathname: string, group: NavGroup): boolean {
  return group.items.some((item) => isActive(pathname, item))
}

function TopDropdown({
  group,
  pathname,
}: {
  group: NavGroup
  pathname: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const active = groupActive(pathname, group)
  const single = group.items.length === 1 ? group.items[0] : null

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  if (single) {
    return (
      <Link
        href={single.href}
        className={[
          'rounded-md px-3 py-1.5 text-[13px] transition-colors',
          isActive(pathname, single)
            ? 'bg-brand/20 font-semibold text-ink'
            : 'text-ink-soft hover:bg-panel-2 hover:text-ink',
        ].join(' ')}
      >
        {single.label}
      </Link>
    )
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className={[
          'inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[13px] transition-colors',
          active || open
            ? 'bg-brand/20 font-semibold text-ink'
            : 'text-ink-soft hover:bg-panel-2 hover:text-ink',
        ].join(' ')}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {group.title}
        <span className="text-[10px] opacity-70">{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <div className="absolute left-0 top-[calc(100%+6px)] z-50 min-w-[180px] rounded-lg border border-line bg-shell/95 p-1.5 shadow-xl backdrop-blur">
          {group.items.map((item) => {
            const itemActive = isActive(pathname, item)
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={[
                  'block rounded-md px-3 py-2 text-[13px] transition-colors',
                  itemActive
                    ? 'bg-brand/18 font-semibold text-ink'
                    : 'text-ink-soft hover:bg-panel-2 hover:text-ink',
                ].join(' ')}
              >
                {item.label}
              </Link>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function Nav({ role }: { role: Role }) {
  const pathname = usePathname()
  const visibleGroups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccess(role, item.section)),
  })).filter((group) => group.items.length > 0)

  return (
    <nav className="flex flex-wrap items-center gap-1">
      {visibleGroups.map((group) => (
        <TopDropdown key={group.title} group={group} pathname={pathname} />
      ))}
    </nav>
  )
}
