'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { LEVEL_LABELS, REPORT_CHANNEL_LABELS } from '@/lib/constants'
import { asStringArray } from '@/lib/json-utils'
import type { FormFieldLike } from '@/lib/flow'
import { Panel } from '@/components/ui'

export interface EventTypeOption {
  id: string
  code: string
  name: string
  flowName: string
  nodeCount: number
  fieldCount: number
  professionalGoal: string
}

interface IntakeFormBundle {
  code: string
  name: string
  description: string | null
  fields: FormFieldLike[]
}

interface AssigneeCandidate {
  id: string
  username: string
  displayName: string
  role: string
}

interface IntakePayload {
  ok: boolean
  error?: string
  startNode?: { code: string; name: string; ownerLabel: string; actions: string }
  nextNode?: {
    code: string
    name: string
    ownerRole: string
    ownerLabel: string
    actions: string
  }
  assigneeCandidates?: AssigneeCandidate[]
  flow?: { name: string; professionalGoal: string }
  forms?: IntakeFormBundle[]
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: FormFieldLike
  value: unknown
  onChange: (v: unknown) => void
}) {
  const options = asStringArray(field.options)

  if (field.key === 'reportChannel') {
    return (
      <select
        className="field"
        value={String(value ?? 'phone')}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {REPORT_CHANNEL_LABELS[opt] ?? opt}
          </option>
        ))}
      </select>
    )
  }

  if (field.key === 'eventLevel') {
    return (
      <select
        className="field"
        value={String(value ?? '2')}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {LEVEL_LABELS[Number(opt)] ?? opt}
          </option>
        ))}
      </select>
    )
  }

  if (field.type === 'bool') {
    const boolVal =
      value === true || value === 'true' || value === '是'
        ? 'true'
        : value === false || value === 'false' || value === '否'
          ? 'false'
          : ''
    return (
      <select
        className="field"
        value={boolVal}
        onChange={(e) => onChange(e.target.value === '' ? '' : e.target.value === 'true')}
      >
        <option value="">请选择</option>
        <option value="true">是</option>
        <option value="false">否</option>
      </select>
    )
  }
  if (field.type === 'select') {
    return (
      <select className="field" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
        <option value="">请选择</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    )
  }
  if (field.type === 'textarea') {
    return (
      <textarea
        className="field min-h-[100px]"
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  return (
    <input className="field" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
  )
}

export function NewTicketForm({ eventTypes }: { eventTypes: EventTypeOption[] }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const defaultType =
    eventTypes.find((t) => t.code === 'T05-A')?.id ??
    eventTypes.find((t) => t.code === 'T01-A')?.id ??
    eventTypes[0]?.id ??
    ''
  const [eventTypeId, setEventTypeId] = useState(defaultType)
  const [intake, setIntake] = useState<IntakePayload | null>(null)
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [selfHandle, setSelfHandle] = useState(false)
  const [assigneeId, setAssigneeId] = useState('')
  const [loadingIntake, setLoadingIntake] = useState(false)
  const [isPending, startTransition] = useTransition()

  const selected = useMemo(
    () => eventTypes.find((t) => t.id === eventTypeId) ?? null,
    [eventTypes, eventTypeId],
  )

  useEffect(() => {
    if (!eventTypeId) return
    let cancelled = false
    setLoadingIntake(true)
    setError(null)
    fetch(`/api/event-types/${eventTypeId}/intake`)
      .then(async (res) => {
        const data = (await res.json()) as IntakePayload
        if (cancelled) return
        if (!data.ok) {
          setIntake(null)
          setError(data.error ?? '加载接报表单失败')
          return
        }
        setIntake(data)
        setAssigneeId('')
        setSelfHandle(false)
        const next: Record<string, unknown> = {
          reportChannel: 'phone',
          eventLevel: 2,
        }
        for (const form of data.forms ?? []) {
          for (const field of form.fields) {
            if (next[field.key] === undefined) next[field.key] = ''
          }
        }
        setValues(next)
      })
      .catch(() => {
        if (!cancelled) setError('加载接报表单失败')
      })
      .finally(() => {
        if (!cancelled) setLoadingIntake(false)
      })
    return () => {
      cancelled = true
    }
  }, [eventTypeId])

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!selected) {
      setError('请选择事件类型')
      return
    }
    if (selected.nodeCount < 1) {
      setError('该事件类型尚未配置流程节点')
      return
    }

    startTransition(async () => {
      try {
        const res = await fetch('/api/tickets', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventTypeId,
            values,
            selfHandle,
            assigneeId: selfHandle ? undefined : assigneeId || null,
          }),
        })
        const text = await res.text()
        let data: { ok?: boolean; ticketId?: string; error?: string } = {}
        try {
          data = text ? (JSON.parse(text) as typeof data) : {}
        } catch {
          setError(`服务器返回异常（HTTP ${res.status}），请重新登录后再试`)
          return
        }
        if (res.status === 401) {
          setError(
            data.error ??
              '登录已失效（常见于清库/重种后仍用旧会话）。请重新登录后再发起工单。',
          )
          router.push(`/login?next=${encodeURIComponent('/tickets/new')}`)
          return
        }
        if (data.ok && data.ticketId) {
          router.push(`/tickets/${data.ticketId}`)
        } else {
          setError(data.error ?? `创建失败（HTTP ${res.status}）`)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '网络异常，请重试')
      }
    })
  }

  if (eventTypes.length === 0) {
    return (
      <Panel title="事件接报" bodyClassName="p-4">
        <p className="text-[13px] text-ink-soft">
          尚无事件类型/流程。请管理员先到
          <Link href="/admin/event-types" className="mx-1 text-cyan underline">
            事件类型
          </Link>
          建立大类，并配置表单与流程。
        </p>
      </Panel>
    )
  }

  return (
    <Panel title="新建工单" bodyClassName="p-4">
      <form onSubmit={handleSubmit} className="grid max-w-3xl gap-4">
        <p className="text-[12px] text-ink-soft">
          选择事件类型后，填写该流程<strong>接报节点</strong>配置的表单，发起后进入待办池由相关人受理。
        </p>

        <div>
          <label className="label">事件类型 *</label>
          <select
            className="field"
            value={eventTypeId}
            onChange={(e) => setEventTypeId(e.target.value)}
            required
          >
            {eventTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
          {selected ? (
            <div className="mt-2 rounded-lg border border-line px-3 py-2 text-[12px]">
              <div>
                流程：<span className="text-cyan">{intake?.flow?.name ?? selected.flowName}</span>
              </div>
              <div className="text-ink-soft">
                {intake?.flow?.professionalGoal ?? selected.professionalGoal}
              </div>
              {intake?.startNode ? (
                <div className="mt-1 text-ink-soft">
                  接报节点：{intake.startNode.code} {intake.startNode.name}（{intake.startNode.ownerLabel}）
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {loadingIntake ? <p className="text-[12px] text-ink-soft">加载接报表单…</p> : null}

        {(intake?.forms ?? []).map((form) => (
          <div key={form.code} className="rounded-lg border border-line p-3">
            <div className="mb-3 text-[13px] font-medium">{form.name}</div>
            {form.description ? (
              <p className="mb-3 text-[11px] text-ink-soft">{form.description}</p>
            ) : null}
            <div className="grid gap-3 md:grid-cols-2">
              {form.fields.map((field) => {
                const required =
                  asStringArray(field.requiredNodes).includes(intake?.startNode?.code ?? 'N1') ||
                  asStringArray(field.requiredNodes).includes('*')
                return (
                  <div
                    key={`${form.code}-${field.key}`}
                    className={field.type === 'textarea' ? 'md:col-span-2' : ''}
                  >
                    <label className="label">
                      {field.label}
                      {required ? <span className="text-danger"> *</span> : null}
                    </label>
                    <FieldControl
                      field={field}
                      value={values[field.key]}
                      onChange={(v) => setValues((prev) => ({ ...prev, [field.key]: v }))}
                    />
                    {field.hint ? <p className="mt-1 text-[10px] text-ink-soft">{field.hint}</p> : null}
                  </div>
                )
              })}
            </div>
          </div>
        ))}

        {intake?.nextNode ? (
          <div className="rounded-lg border border-line p-3">
            <div className="text-[13px] font-medium">研判阶段派给谁</div>
            <p className="mt-1 text-[12px] text-ink-soft">
              仅在大阶段切换时需要重新指派（研判 → 处置 → 结案 → 复盘 → 回访）。下一节点：
              {intake.nextNode.code} {intake.nextNode.name} · 主责{' '}
              <span className="text-cyan">{intake.nextNode.ownerLabel}</span>
            </p>
            <div className="mt-3">
              <label className="label">研判阶段办理人</label>
              <select
                className="field"
                value={assigneeId}
                disabled={selfHandle}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="">不指定 — 进入「{intake.nextNode.ownerLabel}」待办池</option>
                {(intake.assigneeCandidates ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName}（{u.username}）
                  </option>
                ))}
              </select>
              {(intake.assigneeCandidates ?? []).length === 0 ? (
                <p className="mt-1 text-[11px] text-amber">
                  当前没有角色为 {intake.nextNode.ownerRole} 的用户，请先在用户管理中建号，或发起后由值班改派。
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <label className="flex items-center gap-2 text-[12px] text-ink-soft">
          <input
            type="checkbox"
            checked={selfHandle}
            onChange={(e) => {
              setSelfHandle(e.target.checked)
              if (e.target.checked) setAssigneeId('')
            }}
          />
          紧急自办（发起人同时受理，跳过待办池）
        </label>

        {error ? <div className="text-[12px] text-danger">{error}</div> : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={isPending || loadingIntake}>
            {isPending ? '发起中…' : '发起工单'}
          </button>
          <Link href="/tickets/todo" className="btn">
            我的待办
          </Link>
        </div>
      </form>
    </Panel>
  )
}
