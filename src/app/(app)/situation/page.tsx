import { getSituationStats } from '@/lib/stats'
import { SituationDashboard } from '@/components/SituationDashboard'

export const dynamic = 'force-dynamic'

export default async function SituationPage() {
  const stats = await getSituationStats('all')
  return <SituationDashboard initial={stats} />
}
