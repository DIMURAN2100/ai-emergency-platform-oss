'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(null)

    startTransition(async () => {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: String(form.get('username') ?? '').trim(),
          password: String(form.get('password') ?? ''),
        }),
      })

      const data = (await response.json()) as { ok: boolean; error?: string }
      if (!data.ok) {
        setError(data.error ?? '登录失败')
        return
      }

      router.replace(next && next.startsWith('/') ? next : '/')
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div>
        <label className="label" htmlFor="username">
          账号
        </label>
        <input
          id="username"
          name="username"
          className="field"
          placeholder="请输入账号"
          autoComplete="username"
          defaultValue="duty"
          required
        />
      </div>

      <div>
        <label className="label" htmlFor="password">
          密码
        </label>
        <input
          id="password"
          name="password"
          type="password"
          className="field"
          placeholder="请输入密码"
          autoComplete="current-password"
          defaultValue="demo1234"
          required
        />
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[12px] text-danger">
          {error}
        </div>
      ) : null}

      <button type="submit" className="btn btn-primary w-full" disabled={isPending}>
        {isPending ? '登录中…' : '登录'}
      </button>
    </form>
  )
}
