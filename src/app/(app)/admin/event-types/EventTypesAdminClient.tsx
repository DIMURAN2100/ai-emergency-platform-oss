'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Panel } from '@/components/ui'

type Row = {
  id: string
  code: string
  name: string
  coreCapability: string
  onsiteRequired: string
  flowCode: string
  nodeCount: number
  fieldCount: number
  ticketCount: number
}

export function EventTypesAdminClient({ rows }: { rows: Row[] }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const createType = (form: HTMLFormElement) => {
    const fd = new FormData(form)
    setError(null)
    start(async () => {
      const res = await fetch('/api/admin/event-types', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: fd.get('code'),
          name: fd.get('name'),
          coreCapability: fd.get('coreCapability'),
          professionalGoal: fd.get('professionalGoal') || undefined,
          onsiteRequired: fd.get('onsiteRequired') || 'never',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setError(data.error ?? '创建失败')
        return
      }
      form.reset()
      router.push(`/admin/forms?code=${data.item.code}`)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title="业务逻辑说明" bodyClassName="p-4">
        <ol className="list-decimal space-y-1 pl-5 text-[13px] text-ink">
          <li>
            在「事件类型」建立大类（自动生成默认流程骨架 N1→N2→N5→N6）
          </li>
          <li>
            在
            <Link href="/admin/forms" className="mx-1 text-cyan underline">
              表单配置
            </Link>
            为该大类添加字段
          </li>
          <li>
            在
            <Link href="/admin/flows" className="mx-1 text-cyan underline">
              应急流程
            </Link>
            增删节点，并把表单字段绑为可见/必填/硬卡点
          </li>
          <li>
            在
            <Link href="/tickets/new" className="mx-1 text-cyan underline">
              事件接报
            </Link>
            选择事件类型（即选择流程）建单
          </li>
        </ol>
      </Panel>

      <Panel title={`事件大类 · ${rows.length}`} bodyClassName="p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>编码</th>
              <th>名称</th>
              <th>流程</th>
              <th>节点</th>
              <th>表单字段</th>
              <th>工单</th>
              <th>配置</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td className="font-mono text-[12px]">{t.code}</td>
                <td>
                  <div>{t.name}</div>
                  <div className="text-[11px] text-ink-soft">{t.coreCapability}</div>
                </td>
                <td className="font-mono text-[11px]">{t.flowCode}</td>
                <td>{t.nodeCount}</td>
                <td>{t.fieldCount}</td>
                <td>{t.ticketCount}</td>
                <td className="space-x-2 text-[12px]">
                  <Link href={`/admin/forms?code=${t.code}`} className="text-cyan underline">
                    表单
                  </Link>
                  <Link href={`/admin/flows?code=${t.code}`} className="text-cyan underline">
                    流程
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title="新建事件大类（同步创建默认流程）" bodyClassName="p-4">
        <form
          className="grid max-w-3xl gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            createType(e.currentTarget)
          }}
        >
          <div>
            <label className="label">编码 *（T01 格式）</label>
            <input name="code" className="field" placeholder="T13" required />
          </div>
          <div>
            <label className="label">名称 *</label>
            <input name="name" className="field" placeholder="某某安全应急" required />
          </div>
          <div className="md:col-span-2">
            <label className="label">核心能力 *</label>
            <input name="coreCapability" className="field" required />
          </div>
          <div className="md:col-span-2">
            <label className="label">流程专业目标</label>
            <input
              name="professionalGoal"
              className="field"
              placeholder="接报 → 研判 → 处置 → 结案"
            />
          </div>
          <div>
            <label className="label">现场要求</label>
            <select name="onsiteRequired" className="field" defaultValue="never">
              <option value="never">不强制</option>
              <option value="conditional">视情况</option>
              <option value="level12">一二级默认现场</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? '创建中…' : '创建并去配表单'}
            </button>
          </div>
        </form>
        {error ? <div className="mt-2 text-[12px] text-danger">{error}</div> : null}
      </Panel>
    </div>
  )
}
