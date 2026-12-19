import { CrossAxisDashboard } from '@/components/CrossAxisDashboard'
import { getCrossAxisStats } from '@/lib/cross-axis'

export default async function CrossAnalysisPage() {
  const initial = await getCrossAxisStats()
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-[20px] font-semibold">人工智能安全治理五维态势</h1>
        <p className="mt-1 text-[13px] text-ink-soft">
          从风险管理、模型研发、系统部署、应用运行、产业生态五个维度呈现态势，并与事件性质交叉分析，支持下钻情报库。
        </p>
      </header>
      <CrossAxisDashboard initial={initial} />
    </div>
  )
}
