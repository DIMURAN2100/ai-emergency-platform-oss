'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Panel } from '@/components/ui'

type Node = {
  id: string
  code: string
  name: string
  seq: number
  ownerRole: string
  ownerLabel: string
  actions: string
  isGate: boolean
  gateField: string | null
  gateMode: string
  gateHint: string | null
  isConditional: boolean
  conditionExpr: string | null
  nextCodes: unknown
  backCodes: unknown
  statusOnEnter: string
  slaMinutes: number | null
  slaFromLevel: boolean
}

type Field = { id: string; key: string; label: string }
type TypeOpt = { id: string; code: string; name: string }

function asArr(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String) : []
}

export function FlowsAdminClient({
  eventTypes,
  initialTypeId,
  templateName,
  professionalGoal,
  nodes: initialNodes,
  fields,
}: {
  eventTypes: TypeOpt[]
  initialTypeId: string
  templateName: string
  professionalGoal: string
  nodes: Node[]
  fields: Field[]
}) {
  const router = useRouter()
  const [typeId, setTypeId] = useState(initialTypeId)
  const [nodes, setNodes] = useState(initialNodes)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const switchType = (id: string) => {
    setTypeId(id)
    router.push(`/admin/flows?code=${id}`)
  }

  const saveNode = (nodeId: string, body: Record<string, unknown>) => {
    setError(null)
    start(async () => {
      const res = await fetch(`/api/admin/flow-nodes/${nodeId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setError(data.error ?? '保存失败')
        return
      }
      setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, ...data.item } : n)))
      setEditing(null)
      setMsg('节点已保存')
    })
  }

  const addNode = (form: HTMLFormElement) => {
    const fd = new FormData(form)
    const nextCodes = String(fd.get('nextCodes') ?? '')
      .split(/[,，\s]+/)
      .filter(Boolean)
    setError(null)
    start(async () => {
      const res = await fetch('/api/admin/flow-nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventTypeId: typeId,
          code: fd.get('code'),
          name: fd.get('name'),
          ownerRole: fd.get('ownerRole'),
          ownerLabel: fd.get('ownerLabel'),
          actions: fd.get('actions'),
          statusOnEnter: fd.get('statusOnEnter') || 'handling',
          nextCodes,
          insertAfterCode: fd.get('insertAfterCode') || undefined,
          isGate: fd.get('isGate') === 'on',
          gateField: fd.get('gateField') || null,
          gateMode: fd.get('gateMode') || 'true',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setError(data.error ?? '创建失败')
        return
      }
      setMsg('节点已创建')
      form.reset()
      router.refresh()
    })
  }

  const removeNode = (id: string) => {
    if (!confirm('确认删除该节点？')) return
    start(async () => {
      const res = await fetch(`/api/admin/flow-nodes/${id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setError(data.error ?? '删除失败')
        return
      }
      setNodes((prev) => prev.filter((n) => n.id !== id))
      setMsg('节点已删除')
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title="应急流程配置 · 节点调用表单字段" bodyClassName="p-4">
        <p className="mb-3 text-[12px] text-ink-soft">
          每个事件大类绑定一条流程。节点上的「硬卡点字段」必须从
          <Link href={`/admin/forms?code=${typeId}`} className="mx-1 text-cyan underline">
            表单字段
          </Link>
          中选择；接报时选择该大类即走本流程。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select className="field max-w-md" value={typeId} onChange={(e) => switchType(e.target.value)}>
            {eventTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
          <Link href={`/admin/forms?code=${typeId}`} className="btn btn-sm">
            配置表单字段 →
          </Link>
          <Link href="/tickets/new" className="btn btn-sm btn-primary">
            去接报建单
          </Link>
        </div>
        <p className="mt-3 text-[13px]">
          <span className="font-semibold">{templateName}</span>
          <span className="ml-2 text-ink-soft">{professionalGoal}</span>
        </p>
        {error ? <div className="mt-2 text-[12px] text-danger">{error}</div> : null}
        {msg ? <div className="mt-2 text-[12px] text-cyan">{msg}</div> : null}
        {fields.length === 0 ? (
          <div className="mt-3 rounded border border-amber/40 bg-amber/10 px-3 py-2 text-[12px] text-amber">
            本类还没有表单字段。请先去「表单配置」添加字段，再在节点上绑定硬卡点/必填。
          </div>
        ) : null}
      </Panel>

      <Panel title={`流程节点 · ${nodes.length}`} bodyClassName="p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>序</th>
              <th>编码</th>
              <th>名称</th>
              <th>后继</th>
              <th>硬卡点/表单</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {nodes.map((n) => (
              <tr key={n.id}>
                <td className="font-mono text-[11px]">{n.seq}</td>
                <td className="font-mono text-[11px] text-cyan">{n.code}</td>
                <td>
                  <div>{n.name}</div>
                  <div className="text-[11px] text-ink-soft">{n.ownerLabel}</div>
                </td>
                <td className="font-mono text-[11px]">{asArr(n.nextCodes).join(' → ') || '结案'}</td>
                <td className="text-[11px]">
                  {n.isGate ? (
                    <span className="text-amber">
                      卡点 · {n.gateField || '未选字段'}
                    </span>
                  ) : (
                    <span className="text-ink-soft">—</span>
                  )}
                </td>
                <td>
                  <button type="button" className="btn btn-sm mr-1" onClick={() => setEditing(n.id)}>
                    编辑
                  </button>
                  {n.code !== 'N1' ? (
                    <button type="button" className="btn btn-sm" onClick={() => removeNode(n.id)}>
                      删
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      {editing ? (
        <NodeEditor
          node={nodes.find((n) => n.id === editing)!}
          allCodes={nodes.map((n) => n.code)}
          fields={fields}
          onCancel={() => setEditing(null)}
          onSave={saveNode}
          busy={pending}
        />
      ) : null}

      <Panel title="新增流程节点" bodyClassName="p-4">
        <form
          className="grid max-w-4xl gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            addNode(e.currentTarget)
          }}
        >
          <div>
            <label className="label">节点编码 *</label>
            <input name="code" className="field" placeholder="N4a" required />
          </div>
          <div>
            <label className="label">节点名称 *</label>
            <input name="name" className="field" placeholder="专业处置" required />
          </div>
          <div>
            <label className="label">角色</label>
            <select name="ownerRole" className="field" defaultValue="handler">
              <option value="duty">值班员</option>
              <option value="expert">研判专家</option>
              <option value="handler">处置人员</option>
              <option value="enterprise">企业</option>
            </select>
          </div>
          <div>
            <label className="label">主责称谓</label>
            <input name="ownerLabel" className="field" defaultValue="处置人员" />
          </div>
          <div>
            <label className="label">插在哪个节点之后</label>
            <select name="insertAfterCode" className="field" defaultValue="">
              <option value="">不自动串线</option>
              {nodes.map((n) => (
                <option key={n.code} value={n.code}>
                  {n.code} {n.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">后继节点（逗号分隔）</label>
            <input name="nextCodes" className="field" placeholder="N5" />
          </div>
          <div className="md:col-span-2">
            <label className="label">动作说明</label>
            <input name="actions" className="field" placeholder="本节点要做什么" />
          </div>
          <div>
            <label className="label">进入状态</label>
            <input name="statusOnEnter" className="field" defaultValue="handling" />
          </div>
          <div className="flex items-end gap-3">
            <label className="flex items-center gap-2 text-[12px]">
              <input name="isGate" type="checkbox" /> 硬卡点
            </label>
            <select name="gateField" className="field">
              <option value="">卡点字段（从表单选）</option>
              {fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.key} · {f.label}
                </option>
              ))}
            </select>
            <select name="gateMode" className="field max-w-[140px]" defaultValue="true">
              <option value="true">必须为是</option>
              <option value="answered">必须有值</option>
            </select>
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? '提交中…' : '添加节点'}
            </button>
          </div>
        </form>
      </Panel>
    </div>
  )
}

function NodeEditor({
  node,
  allCodes,
  fields,
  onCancel,
  onSave,
  busy,
}: {
  node: Node
  allCodes: string[]
  fields: Field[]
  onCancel: () => void
  onSave: (id: string, body: Record<string, unknown>) => void
  busy: boolean
}) {
  const [name, setName] = useState(node.name)
  const [actions, setActions] = useState(node.actions)
  const [nextCodes, setNextCodes] = useState(asArr(node.nextCodes).join(','))
  const [isGate, setIsGate] = useState(node.isGate)
  const [gateField, setGateField] = useState(node.gateField ?? '')
  const [gateMode, setGateMode] = useState(node.gateMode || 'true')
  const [gateHint, setGateHint] = useState(node.gateHint ?? '')
  const [ownerLabel, setOwnerLabel] = useState(node.ownerLabel)

  return (
    <Panel title={`编辑节点 ${node.code}`} bodyClassName="p-4">
      <div className="grid max-w-3xl gap-3 md:grid-cols-2">
        <div>
          <label className="label">名称</label>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label">主责称谓</label>
          <input className="field" value={ownerLabel} onChange={(e) => setOwnerLabel(e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label className="label">动作说明</label>
          <input className="field" value={actions} onChange={(e) => setActions(e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label className="label">后继节点（逗号分隔）可选：{allCodes.join(', ')}</label>
          <input className="field" value={nextCodes} onChange={(e) => setNextCodes(e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <input type="checkbox" checked={isGate} onChange={(e) => setIsGate(e.target.checked)} />
          <span className="text-[12px]">硬卡点（离开本节点前校验表单字段）</span>
        </div>
        <div>
          <label className="label">卡点字段（调用表单）</label>
          <select className="field" value={gateField} onChange={(e) => setGateField(e.target.value)}>
            <option value="">无</option>
            {fields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.key} · {f.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">卡点模式</label>
          <select className="field" value={gateMode} onChange={(e) => setGateMode(e.target.value)}>
            <option value="true">必须为「是」</option>
            <option value="answered">必须填写</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="label">卡点提示</label>
          <input className="field" value={gateHint} onChange={(e) => setGateHint(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              onSave(node.id, {
                name,
                actions,
                ownerLabel,
                nextCodes: nextCodes.split(/[,，\s]+/).filter(Boolean),
                isGate,
                gateField: gateField || null,
                gateMode,
                gateHint: gateHint || null,
              })
            }
          >
            保存
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            取消
          </button>
        </div>
      </div>
    </Panel>
  )
}
