import { getBoardStats } from '@/lib/stats'
import { BoardDashboard } from '@/components/BoardDashboard'

export const dynamic = 'force-dynamic'

export default async function BoardPage() {
  const stats = await getBoardStats()
  return <BoardDashboard stats={stats} />
}
