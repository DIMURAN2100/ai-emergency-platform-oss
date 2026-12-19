import { requireUser } from '@/lib/auth'
import { ROLE_LABELS } from '@/lib/rbac'
import { Nav } from '@/components/Nav'
import { Clock } from '@/components/Clock'
import { LogoutButton } from '@/components/LogoutButton'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-shell/85 backdrop-blur">
        <div className="flex h-[58px] items-center gap-4 px-4 lg:px-5">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-cyan to-brand text-[13px] font-bold text-white">
              AI
            </div>
            <div className="leading-tight">
              <div className="text-[13px] font-semibold">安全应急响应平台</div>
              <div className="hidden text-[10px] text-ink-soft sm:block">本地部署</div>
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <Nav role={user.role} />
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <Clock />
            <span className="tag hidden xl:inline-flex">7×24 0755-8991-2470</span>
            <div className="hidden text-right leading-tight md:block">
              <div className="text-[12px] font-medium">{user.displayName}</div>
              <div className="text-[10px] text-ink-soft">{ROLE_LABELS[user.role]}</div>
            </div>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="min-w-0 flex-1 p-4 lg:p-5">{children}</main>
    </div>
  )
}
