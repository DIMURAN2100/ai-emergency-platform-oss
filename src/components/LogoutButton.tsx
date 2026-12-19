'use client'

import { useState } from 'react'

export function LogoutButton() {
  const [pending, setPending] = useState(false)

  const handleLogout = async () => {
    if (pending) return
    setPending(true)
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      })
    } catch {
      // 即使接口失败也跳转登录，避免卡在「退出中」
    }
    // 硬跳转：避免 router.refresh 在已失效会话下重刷整站导致卡住
    window.location.assign('/login')
  }

  return (
    <button type="button" className="btn btn-sm" onClick={handleLogout} disabled={pending}>
      {pending ? '退出中…' : '退出'}
    </button>
  )
}
