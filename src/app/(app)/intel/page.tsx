import { Suspense } from 'react'
import { IntelListClient } from './IntelListClient'

export const dynamic = 'force-dynamic'

export default function IntelPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-ink-soft">加载情报库…</div>}>
      <IntelListClient />
    </Suspense>
  )
}
