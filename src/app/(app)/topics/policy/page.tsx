import { PolicyTopicDashboard } from '@/components/PolicyTopicDashboard'
import { getPolicyTopicStats } from '@/lib/cross-axis'

export default async function PolicyTopicPage() {
  const initial = await getPolicyTopicStats()
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-[20px] font-semibold">政策与合规专题</h1>
        <p className="mt-1 text-[13px] text-ink-soft">
          政策环境类情报聚合视图，区分国内/境外与监管子标签，对应需求 P-S-16。
        </p>
      </header>
      <PolicyTopicDashboard initial={initial} />
    </div>
  )
}
