'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { Panel } from '@/components/ui'

type Field = {
  id: string
  key: string
  label: string
  type: string
  options: unknown
  group: string
  seq: number
  visibleNodes: unknown
  requiredNodes: unknown
  hint: string | null
}

type TypeOpt = { id: string; code: string; name: string }

type NodeOpt = { code: string; name: string }

function asArr(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String) : []
}

export function FormsAdminClient({
  eventTypes,
  initialTypeId,
  nodes,
  fields: initialFields,
}: {
  eventTypes: TypeOpt[]
  initialTypeId: string
  nodes: NodeOpt[]
  fields: Field[]
}) {
  const router = useRouter()
  const [typeId, setTypeId] = useState(initialTypeId)
  const [fields, setFields] = useState(initialFields)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const nodeCodes = useMemo(() => nodes.map((n) => n.code), [nodes])

  const switchType = (id: string) => {
    setTypeId(id)
    router.push(`/admin/forms?code=${id}`)
  }

  const reload = () => router.refresh()

  const createField = (form: HTMLFormElement) => {
    const fd = new FormData(form)
    const optionsRaw = String(fd.get('options') ?? '').trim()
    const visible = String(fd.get('visibleNodes') ?? '*')
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const required = String(fd.get('requiredNodes') ?? '')
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    setError(null)
    setMsg(null)
    start(async () => {
      const res = await fetch('/api/admin/form-fields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventTypeId: typeId,
          key: fd.get('key'),
          label: fd.get('label'),
          type: fd.get('type'),
          group: fd.get('group'),
          options: optionsRaw ? optionsRaw.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : undefined,
          visibleNodes: visible.length ? visible : ['*'],
          requiredNodes: required,
          hint: fd.get('hint') || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setError(data.error ?? '创建失败')
        return
      }
      setMsg('表单字段已创建。可在「应急流程」中把字段绑到节点（可见/必填/硬卡点）。')
      form.reset()
      reload()
    })
  }

  const saveBind = (field: Field, visible: string[], required: string[]) => {
    setError(null)
    start(async () => {
      const res = await fetch(`/api/admin/form-fields/${field.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibleNodes: visible, requiredNodes: required }),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setError(data.error ?? '保存失败')
        return
      }
      setFields((prev) => prev.map((f) => (f.id === field.id ? { ...f, ...data.item } : f)))
      setMsg(`已更新字段「${field.label}」的节点绑定`)
    })
  }

  const removeField = (id: string) => {
    if (!confirm('确认删除该表单字段？')) return
    start(async () => {
      const res = await fetch(`/api/admin/form-fields/${id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setError(data.error ?? '删除失败')
        return
      }
      setFields((prev) => prev.filter((f) => f.id !== id))
      setMsg('字段已删除')
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title="表单配置 · 按事件大类管理字段" bodyClassName="p-4">
        <p className="mb-3 text-[12px] text-ink-soft">
          业务顺序：① 配置本类表单字段 → ② 在
          <Link href={`/admin/flows?code=${typeId}`} className="mx-1 text-cyan underline">
            应急流程
          </Link>
          中把字段绑定到节点 → ③ 接报时选择事件类型进入对应流程。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="label mb-0">事件大类</label>
          <select
            className="field max-w-md"
            value={typeId}
            onChange={(e) => switchType(e.target.value)}
          >
            {eventTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
          <Link href={`/admin/flows?code=${typeId}`} className="btn btn-sm">
            去配置流程 →
          </Link>
        </div>
        {error ? <div className="mt-2 text-[12px] text-danger">{error}</div> : null}
        {msg ? <div className="mt-2 text-[12px] text-cyan">{msg}</div> : null}
      </Panel>

      <Panel title="新建表单字段" bodyClassName="p-4">
        <form
          className="grid max-w-4xl gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            createField(e.currentTarget)
          }}
        >
          <div>
            <label className="label">字段键 key *</label>
            <input name="key" className="field" placeholder="如 site_location" required />
          </div>
          <div>
            <label className="label">显示名称 *</label>
            <input name="label" className="field" placeholder="如 现场位置" required />
          </div>
          <div>
            <label className="label">组件类型</label>
            <select name="type" className="field" defaultValue="text">
              <option value="text">单行文本</option>
              <option value="textarea">多行文本</option>
              <option value="number">数字</option>
              <option value="select">下拉</option>
              <option value="bool">是否</option>
              <option value="date">日期</option>
            </select>
          </div>
          <div>
            <label className="label">分组</label>
            <select name="group" className="field" defaultValue="action">
              <option value="identity">对象身份</option>
              <option value="risk">风险判定</option>
              <option value="action">处置动作</option>
              <option value="retest">复测/报送</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="label">下拉选项（逗号分隔，仅 select）</label>
            <input name="options" className="field" placeholder="确认处置,忽略,误报" />
          </div>
          <div>
            <label className="label">可见节点（默认 * 全部）</label>
            <input
              name="visibleNodes"
              className="field"
              placeholder={`* 或 ${nodeCodes.slice(0, 4).join(',')}`}
              defaultValue="*"
            />
          </div>
          <div>
            <label className="label">必填节点</label>
            <input name="requiredNodes" className="field" placeholder="N2,N4a" />
          </div>
          <div className="md:col-span-2">
            <label className="label">提示</label>
            <input name="hint" className="field" />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? '保存中…' : '添加字段'}
            </button>
          </div>
        </form>
      </Panel>

      <Panel title={`字段列表 · ${fields.length} 个`} bodyClassName="p-4">
        <div className="flex flex-col gap-4">
          {fields.length === 0 ? (
            <p className="text-[13px] text-ink-soft">本类尚无表单字段，请先添加。</p>
          ) : null}
          {fields.map((field) => (
            <FieldBindRow
              key={field.id}
              field={field}
              nodes={nodes}
              onSave={saveBind}
              onDelete={removeField}
              busy={pending}
            />
          ))}
        </div>
      </Panel>
    </div>
  )
}

function FieldBindRow({
  field,
  nodes,
  onSave,
  onDelete,
  busy,
}: {
  field: Field
  nodes: NodeOpt[]
  onSave: (field: Field, visible: string[], required: string[]) => void
  onDelete: (id: string) => void
  busy: boolean
}) {
  const [visible, setVisible] = useState(() => asArr(field.visibleNodes))
  const [required, setRequired] = useState(() => asArr(field.requiredNodes))
  const all = visible.includes('*')

  const toggleVisible = (code: string) => {
    if (code === '*') {
      setVisible(['*'])
      return
    }
    setVisible((prev) => {
      const base = prev.filter((c) => c !== '*')
      return base.includes(code) ? base.filter((c) => c !== code) : [...base, code]
    })
  }

  const toggleRequired = (code: string) => {
    setRequired((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    )
  }

  return (
    <div className="rounded-lg border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[12px] text-cyan">{field.key}</span>
          <span className="ml-2 text-[13px] font-semibold">{field.label}</span>
          <span className="ml-2 text-[11px] text-ink-soft">
            {field.type} · {field.group}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy}
            onClick={() => onSave(field, visible.length ? visible : ['*'], required)}
          >
            保存绑定
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onDelete(field.id)}>
            删除
          </button>
        </div>
      </div>
      <div className="mb-2 text-[11px] text-ink-soft">可见节点（勾选 * 表示全流程可见）</div>
      <div className="mb-3 flex flex-wrap gap-2">
        <label className="flex items-center gap-1 text-[12px]">
          <input type="checkbox" checked={all} onChange={() => toggleVisible('*')} /> *
        </label>
        {nodes.map((n) => (
          <label key={n.code} className="flex items-center gap-1 text-[12px]">
            <input
              type="checkbox"
              checked={!all && visible.includes(n.code)}
              disabled={all}
              onChange={() => toggleVisible(n.code)}
            />
            {n.code}
          </label>
        ))}
      </div>
      <div className="mb-2 text-[11px] text-ink-soft">必填节点</div>
      <div className="flex flex-wrap gap-2">
        {nodes.map((n) => (
          <label key={n.code} className="flex items-center gap-1 text-[12px]">
            <input
              type="checkbox"
              checked={required.includes(n.code)}
              onChange={() => toggleRequired(n.code)}
            />
            {n.code}
          </label>
        ))}
      </div>
    </div>
  )
}
