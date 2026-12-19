import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { LoginForm } from './LoginForm'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const user = await getCurrentUser()
  if (user) redirect('/')

  const { next } = await searchParams

  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-xl bg-gradient-to-br from-cyan to-brand text-lg font-bold text-white">
            AI
          </div>
          <h1 className="text-[17px] font-semibold">AI（机器人）安全应急响应平台</h1>
          <p className="mt-1 text-[12px] text-ink-soft">多维度 AI 安全信息采集及治理平台</p>
        </div>

        <div className="panel p-5">
          <LoginForm next={next} />
        </div>

        <div className="panel mt-4 p-4 text-[11px] leading-relaxed text-ink-soft">
          <div className="mb-2 font-medium text-ink">演示账号（密码均为 demo1234）</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono">
            <span>leader · 领导指挥席</span>
            <span>analyst · 态势分析员</span>
            <span>duty · 值班员</span>
            <span>expert · 研判专家</span>
            <span>handler · 处置人员</span>
            <span>admin · 系统管理员</span>
          </div>
        </div>
      </div>
    </div>
  )
}
