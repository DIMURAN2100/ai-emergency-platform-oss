'use client'

import { useEffect, useState } from 'react'

const FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
}

export function Clock() {
  const [now, setNow] = useState<string>('')

  useEffect(() => {
    const tick = () => setNow(new Intl.DateTimeFormat('zh-CN', FORMAT).format(new Date()))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <span className="font-mono text-[12px] text-ink-soft tabular-nums" suppressHydrationWarning>
      {now || '—'}
    </span>
  )
}
