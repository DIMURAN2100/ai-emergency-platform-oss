'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import {
  buildFlowTrack,
  isFieldRequired,
  isFieldVisible,
  resolveAdvanceNextNode,
  type FlowNodeLike,
  type FormFieldLike,
} from '@/lib/flow'
import { FIELD_GROUP_LABELS } from '@/lib/flow-defs'
import { FLOW_PHASE_LABELS, getNodePhase, isSamePhase } from '@/lib/flow-phase'
import { asStringArray } from '@/lib/json-utils'
import {
  LevelBadge,
  Panel,
  SlaCell,
  StatusBadge,
  formatDateTime,
} from '@/components/ui'
import { LEVEL_LABELS, REPORT_CHANNEL_LABELS, TICKET_STATUS_LABELS } from '@/lib/constants'
import { canOperateNode, isReadOnly } from '@/lib/rbac'
import { canAssignTickets } from '@/lib/todo'
import type { Role } from '@/lib/session'

const SATISFACTION_OPTIONS = [
  '1分（很不满意）',
  '2分（不满意）',
  '3分（一般）',
  '4分（满意）',
  '5分（非常满意）',
]

interface TicketDetailProps {
  ticket: {
    id: string
    ticketNo: string
    title: string
    description: string
    enterpriseName: string
    eventLevel: number
    status: string
    currentNodeCode: string
    currentOwnerRole: string | null
    reportChannel: string
    reportTime: string
    impactAssessment: string | null
    responsePlan: string | null
    slaDeadline: string | null
    acceptedAt: string | null
    assigneeId: string | null
    satisfaction: number | null
    extra: Record<string, unknown>
    originEventType: string | null
    eventType: { name: string; code: string; coreCapability: string }
    assignee: { displayName: string } | null
    nodeLogs: Array<{ nodeCode: string; nodeName: string; action: string; remark: string | null; createdAt: string }>
    relatedIntel: Array<{ id: string; title: string; translatedZh: string | null }>
  }
  nodes: FlowNodeLike[]
  fields: FormFieldLike[]
  completedCodes: string[]
  currentUser: { id: string; role: string; displayName: string } | null
  assignCandidates: Array<{ id: string; displayName: string; role: string; username: string }>
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FormFieldLike
  value: unknown
  onChange: (v: unknown) => void
}) {
  const options = asStringArray(field.options)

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
        className="field min-h-[88px]"
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  if (field.type === 'number') {
    return (
      <input
        className="field"
        type="number"
        value={value === undefined || value === null ? '' : Number(value)}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    )
  }
  return <input className="field" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
}

export function TicketDetailClient({
  ticket,
  nodes,
  fields,
  completedCodes,
  currentUser,
  assignCandidates,
}: TicketDetailProps) {
  const router = useRouter()
  const [extra, setExtra] = useState<Record<string, unknown>>(ticket.extra)
  const [assignTo, setAssignTo] = useState(ticket.assigneeId ?? '')
  const [nextAssigneeId, setNextAssigneeId] = useState('')
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  const currentNode = nodes.find((n) => n.code === ticket.currentNodeCode)
  const phase = getNodePhase(ticket.currentNodeCode)
  const track = buildFlowTrack(nodes, ticket.currentNodeCode, { level: ticket.eventLevel, extra }, completedCodes)
  const nextNode = currentNode
    ? resolveAdvanceNextNode(currentNode, nodes, { level: ticket.eventLevel, extra }, completedCodes)
    : null
  const toParallelSibling = Boolean(
    nextNode &&
      currentNode?.parallelGroup &&
      nextNode.parallelGroup === currentNode.parallelGroup,
  )
  const crossingPhase = Boolean(
    nextNode &&
      currentNode &&
      !toParallelSibling &&
      !isSamePhase(currentNode.code, nextNode.code),
  )
  const readOnly = !!currentUser && isReadOnly(currentUser.role as Role)
  const canOperate =
    !!currentUser &&
    !readOnly &&
    canOperateNode(currentUser.role as Role, currentNode?.ownerRole ?? ticket.currentOwnerRole)
  const nodeNeedsSatisfaction = fields.some(
    (f) =>
      (f.key === 'satisfaction' || f.key === 'followup_suggestion') &&
      isFieldRequired(f, ticket.currentNodeCode),
  )
  const isFollowupNode =
    ticket.currentNodeCode === 'N7' ||
    ticket.status === 'awaiting_followup' ||
    nodeNeedsSatisfaction ||
    Boolean(currentNode?.name?.includes('回访')) ||
    Boolean(currentNode?.actions?.includes('满意度'))

  /** 回访节点：只展示回访相关字段，避免被接报身份字段淹没 */
  const visibleFields = fields.filter((f) => {
    if (!currentNode || !isFieldVisible(f, currentNode.code)) return false
    if (isFollowupNode) {
      return f.group === 'followup' || f.key === 'satisfaction' || f.key === 'followup_suggestion'
    }
    return true
  })
  const backOptions = currentNode ? asStringArray(currentNode.backCodes) : []
  const needsAccept = ticket.status !== 'closed' && !ticket.acceptedAt
  const canAssign =
    !!currentUser && canAssignTickets(currentUser.role) && ticket.status !== 'closed' && !readOnly

  const setField = (key: string, value: unknown) => {
    setExtra((prev) => ({ ...prev, [key]: value }))
  }

  const accept = () => {
    startTransition(async () => {
      const res = await fetch(`/api/tickets/${ticket.id}/accept`, { method: 'POST' })
      const data = await res.json()
      if (data.ok) {
        setMessage({ type: 'ok', text: '已受理，可填写表单并推进' })
        router.refresh()
      } else {
        setMessage({ type: 'err', text: data.error ?? '受理失败' })
      }
    })
  }

  const assign = () => {
    if (!assignTo) {
      setMessage({ type: 'err', text: '请选择办理人' })
      return
    }
    startTransition(async () => {
      const res = await fetch(`/api/tickets/${ticket.id}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assigneeId: assignTo }),
      })
      const data = await res.json()
      if (data.ok) {
        setMessage({ type: 'ok', text: '已指派，等待对方受理' })
        router.refresh()
      } else {
        setMessage({ type: 'err', text: data.error ?? '指派失败' })
      }
    })
  }

  const saveExtra = () => {
    startTransition(async () => {
      await fetch(`/api/tickets/${ticket.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extra }),
      })
      setMessage({ type: 'ok', text: '表单已保存' })
      router.refresh()
    })
  }

  const advance = () => {
    if (isFollowupNode) {
      if (!extra.satisfaction) {
        setMessage({ type: 'err', text: '请先选择满意度评分' })
        return
      }
      if (!String(extra.followup_suggestion ?? '').trim()) {
        setMessage({ type: 'err', text: '请填写回访意见与建议' })
        return
      }
    }
    startTransition(async () => {
      const res = await fetch(`/api/tickets/${ticket.id}/advance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extra,
          nextAssigneeId: crossingPhase ? nextAssigneeId || null : undefined,
        }),
      })
      const data = await res.json()
      if (data.ok) {
        setMessage({
          type: 'ok',
          text: crossingPhase
            ? `已进入下一阶段「${nextNode ? FLOW_PHASE_LABELS[getNodePhase(nextNode.code)] : ''}」`
            : '本阶段内节点已推进',
        })
        router.refresh()
      } else {
        const detail = data.issues?.map((i: { message: string }) => i.message).join('；') ?? data.error
        setMessage({ type: 'err', text: detail ?? '推进失败' })
      }
    })
  }

  const goBack = (targetCode: string) => {
    startTransition(async () => {
      const res = await fetch(`/api/tickets/${ticket.id}/back`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetCode }),
      })
      const data = await res.json()
      if (data.ok) {
        setMessage({ type: 'ok', text: '已退回上一节点' })
        router.refresh()
      } else {
        setMessage({ type: 'err', text: data.error ?? '退回失败' })
      }
    })
  }

  const grouped = (isFollowupNode
    ? ['followup', 'retest']
    : ['identity', 'risk', 'action', 'retest', 'followup']
  )
    .map((group) => ({
      group,
      label: FIELD_GROUP_LABELS[group] ?? group,
      items: visibleFields.filter((f) => f.group === group),
    }))
    .filter((g) => g.items.length > 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[13px] text-[#7fa8ff]">{ticket.ticketNo}</span>
            <LevelBadge level={ticket.eventLevel} />
            <StatusBadge status={ticket.status} />
          </div>
          <h2 className="mt-1 text-[18px] font-semibold">{ticket.title}</h2>
          <p className="mt-1 text-[12px] text-ink-soft">
            {ticket.eventType.name} · {ticket.enterpriseName} · 接报 {formatDateTime(ticket.reportTime)}
          </p>
        </div>
        <div className="text-right text-[12px]">
          <div>
            当前阶段：<strong>{FLOW_PHASE_LABELS[phase]}</strong>
            <span className="text-ink-soft"> · {currentNode?.name ?? ticket.currentNodeCode}</span>
          </div>
          <div className="mt-1">
            SLA：<SlaCell deadline={ticket.slaDeadline ? new Date(ticket.slaDeadline) : null} closed={ticket.status === 'closed'} />
          </div>
          <div className="mt-1 text-ink-soft">
            主责角色：{ticket.currentOwnerRole ?? currentNode?.ownerRole ?? '—'}
          </div>
          {ticket.assignee ? (
            <div className="mt-1">
              {needsAccept ? '已指派' : '责任人'}：{ticket.assignee.displayName}
            </div>
          ) : (
            <div className="mt-1 text-amber">待办池（未指定人）</div>
          )}
          {ticket.satisfaction != null ? (
            <div className="mt-1 text-lime">满意度：{ticket.satisfaction} / 5</div>
          ) : null}
          {typeof ticket.extra.followup_suggestion === 'string' &&
          ticket.extra.followup_suggestion.trim() &&
          (ticket.status === 'closed' || ticket.currentNodeCode === 'N7') ? (
            <div className="mt-1 max-w-[280px] text-left text-[11px] text-ink-soft xl:ml-auto">
              回访建议：{ticket.extra.followup_suggestion}
            </div>
          ) : null}
        </div>
      </div>

      {needsAccept ? (
        <div className="rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-[13px]">
          「{FLOW_PHASE_LABELS[phase]}」阶段待受理
          {ticket.assignee ? `（已指派 ${ticket.assignee.displayName}）` : `（${currentNode?.ownerLabel ?? '相关角色'} 待办池）`}
          。同阶段内后续节点无需再次受理。
        </div>
      ) : null}

      <Panel title="流程进度" bodyClassName="p-4">
        <div className="flex flex-wrap gap-2">
          {track.map(({ node, state }) => (
            <div
              key={node.code}
              className={[
                'rounded-lg border px-3 py-2 text-[11px]',
                state === 'current'
                  ? 'border-cyan bg-cyan/12 text-cyan'
                  : state === 'done'
                    ? 'border-teal/40 bg-teal/8 text-teal'
                    : state === 'skipped'
                      ? 'border-line bg-panel-2 text-ink-soft/50 line-through'
                      : 'border-line bg-panel-2 text-ink-soft',
              ].join(' ')}
            >
              <div className="font-mono">{node.code}</div>
              <div className="mt-0.5 max-w-[120px] truncate">{node.name}</div>
              {node.isGate ? <div className="mt-1 text-[10px] text-amber">硬卡点</div> : null}
            </div>
          ))}
        </div>
        {currentNode ? (
          <p className="mt-3 text-[12px] text-ink-soft">
            <strong>{currentNode.ownerLabel}</strong>：{currentNode.actions}
          </p>
        ) : null}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          {isFollowupNode ? (
            <Panel title="回访评价（必填）" bodyClassName="p-4">
              <p className="mb-3 text-[12px] text-ink-soft">
                向企业/报告人完成回访后，请填写满意度与意见建议，再推进结案。
              </p>
              <div className="grid gap-3">
                <div>
                  <label className="label">
                    满意度评分 <span className="text-danger">*</span>
                  </label>
                  <select
                    className="field"
                    value={String(extra.satisfaction ?? '')}
                    disabled={ticket.status === 'closed'}
                    onChange={(e) => setField('satisfaction', e.target.value)}
                  >
                    <option value="">请选择 1–5 分</option>
                    {SATISFACTION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">
                    回访意见与建议 <span className="text-danger">*</span>
                  </label>
                  <textarea
                    className="field min-h-[120px]"
                    placeholder="对方反馈、改进建议或未尽事宜"
                    value={String(extra.followup_suggestion ?? '')}
                    disabled={ticket.status === 'closed'}
                    onChange={(e) => setField('followup_suggestion', e.target.value)}
                  />
                </div>
              </div>
            </Panel>
          ) : null}

          {!isFollowupNode ? (
            <Panel title="事件描述" bodyClassName="p-4">
              <p className="text-[13px] leading-relaxed">{ticket.description}</p>
              {ticket.impactAssessment ? (
                <p className="mt-3 text-[12px] text-ink-soft">影响评估：{ticket.impactAssessment}</p>
              ) : null}
            </Panel>
          ) : null}

          {!isFollowupNode
            ? grouped.map(({ group, label, items }) => (
                <Panel key={group} title={`${label}字段`} bodyClassName="p-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    {items.map((field) => (
                      <div key={field.key} className={field.type === 'textarea' ? 'md:col-span-2' : ''}>
                        <label className="label">
                          {field.label}
                          {asStringArray(field.requiredNodes).includes(currentNode?.code ?? '') ||
                          asStringArray(field.requiredNodes).includes('*') ? (
                            <span className="text-danger"> *</span>
                          ) : null}
                        </label>
                        <FieldInput
                          field={field}
                          value={extra[field.key]}
                          onChange={(v) => setField(field.key, v)}
                        />
                        {field.hint ? <p className="mt-1 text-[10px] text-ink-soft">{field.hint}</p> : null}
                      </div>
                    ))}
                  </div>
                </Panel>
              ))
            : null}

          <Panel title="流转留痕" bodyClassName="p-0">
            <table className="data-table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>节点</th>
                  <th>动作</th>
                  <th>备注</th>
                </tr>
              </thead>
              <tbody>
                {ticket.nodeLogs.map((log, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap text-[11px] text-ink-soft">{formatDateTime(log.createdAt)}</td>
                    <td className="text-[12px]">{log.nodeName}</td>
                    <td className="text-[12px]">{log.action}</td>
                    <td className="text-[12px] text-ink-soft">{log.remark ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="处置操作" bodyClassName="p-4">
            <div className="flex flex-col gap-2">
              {readOnly ? (
                <div className="rounded-lg border border-line bg-panel px-2 py-1.5 text-[12px] text-ink-soft">
                  当前角色为只读（领导/审计），可查看流程与留痕，不可受理或推进。
                </div>
              ) : null}
              {!readOnly && !canOperate ? (
                <div className="rounded-lg border border-amber/40 bg-amber/10 px-2 py-1.5 text-[12px] text-amber">
                  本节点主责角色为「{currentNode?.ownerRole ?? ticket.currentOwnerRole ?? '未指定'}」，您无权操作。
                </div>
              ) : null}
              {isFollowupNode ? (
                <div className="rounded-lg border-2 border-amber bg-amber/15 p-3">
                  <div className="mb-2 text-[13px] font-semibold text-amber">回访评价（必填）</div>
                  <label className="label">
                    满意度评分 <span className="text-danger">*</span>
                  </label>
                  <select
                    className="field"
                    value={String(extra.satisfaction ?? '')}
                    disabled={ticket.status === 'closed'}
                    onChange={(e) => setField('satisfaction', e.target.value)}
                  >
                    <option value="">请选择 1–5 分</option>
                    {SATISFACTION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <label className="label mt-2">
                    回访意见与建议 <span className="text-danger">*</span>
                  </label>
                  <textarea
                    className="field min-h-[88px]"
                    placeholder="对方反馈、改进建议或未尽事宜"
                    value={String(extra.followup_suggestion ?? '')}
                    disabled={ticket.status === 'closed'}
                    onChange={(e) => setField('followup_suggestion', e.target.value)}
                  />
                </div>
              ) : null}
              {needsAccept && canOperate ? (
                <button type="button" className="btn btn-primary" disabled={isPending} onClick={accept}>
                  受理本阶段
                </button>
              ) : null}
              {!needsAccept && canOperate ? (
                <div className="rounded-lg border border-teal/30 bg-teal/10 px-2 py-1.5 text-[11px] text-teal">
                  已受理「{FLOW_PHASE_LABELS[phase]}」阶段，本阶段内可连续推进
                </div>
              ) : null}
              {toParallelSibling && nextNode ? (
                <div className="rounded-lg border border-cyan/40 bg-cyan/10 px-2 py-1.5 text-[11px] text-cyan">
                  完成本节点后将进入并行同伴「{nextNode.name}」，全部完成后才汇合结案确认。
                </div>
              ) : null}
              {canAssign ? (
                <div className="rounded-lg border border-line p-2">
                  <div className="label">本阶段指派 / 改派</div>
                  <select
                    className="field"
                    value={assignTo}
                    onChange={(e) => setAssignTo(e.target.value)}
                  >
                    <option value="">选择办理人</option>
                    {assignCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} · {u.role}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm mt-2 w-full"
                    disabled={isPending || !assignTo}
                    onClick={assign}
                  >
                    确认指派
                  </button>
                </div>
              ) : null}
              {crossingPhase && nextNode && !needsAccept ? (
                <div className="rounded-lg border border-cyan/40 bg-cyan/10 p-2">
                  <div className="label">下一阶段办理人（可选）</div>
                  <p className="mb-1 text-[11px] text-ink-soft">
                    即将进入「{FLOW_PHASE_LABELS[getNodePhase(nextNode.code)]}」· {nextNode.name}
                  </p>
                  <select
                    className="field"
                    value={nextAssigneeId}
                    onChange={(e) => setNextAssigneeId(e.target.value)}
                  >
                    <option value="">不指定 — 进入角色待办池</option>
                    {assignCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} · {u.role}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <button
                type="button"
                className="btn"
                disabled={
                  isPending ||
                  ticket.status === 'closed' ||
                  !canOperate ||
                  (needsAccept && !isFollowupNode)
                }
                onClick={saveExtra}
              >
                保存表单
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isPending || ticket.status === 'closed' || needsAccept || !canOperate}
                onClick={advance}
              >
                {isFollowupNode
                  ? '提交回访并结案'
                  : toParallelSibling
                    ? '完成本节点并进入并行同伴'
                    : crossingPhase
                      ? '完成本阶段并移交'
                      : '完成本节点（同阶段继续）'}
              </button>
              {backOptions.length > 0 && canOperate ? (
                <div className="mt-2 border-t border-line pt-3">
                  <div className="label">退回节点</div>
                  {backOptions.map((code) => {
                    const node = nodes.find((n) => n.code === code)
                    return (
                      <button
                        key={code}
                        type="button"
                        className="btn btn-sm mt-1 w-full"
                        disabled={isPending || ticket.status === 'closed'}
                        onClick={() => goBack(code)}
                      >
                        退回 · {node?.name ?? code}
                      </button>
                    )
                  })}
                </div>
              ) : null}
            </div>
          </Panel>

          <Panel title="公共信息" bodyClassName="p-4 text-[12px] text-ink-soft">
            <div className="flex flex-col gap-1">
              <div>接报渠道：{REPORT_CHANNEL_LABELS[ticket.reportChannel]}</div>
              <div>核心能力域：{ticket.eventType.coreCapability}</div>
              <div>状态：{TICKET_STATUS_LABELS[ticket.status]}</div>
              <div>级别：{LEVEL_LABELS[ticket.eventLevel]}</div>
            </div>
          </Panel>

          {ticket.relatedIntel.length > 0 ? (
            <Panel title="关联情报" bodyClassName="p-4">
              {ticket.relatedIntel.map((intel) => (
                <Link key={intel.id} href={`/intel/${intel.id}`} className="block text-[12px] text-[#7fa8ff] hover:underline">
                  {intel.translatedZh ?? intel.title}
                </Link>
              ))}
            </Panel>
          ) : null}

          {message ? (
            <div
              className={`rounded-lg px-3 py-2 text-[12px] ${
                message.type === 'ok' ? 'border border-teal/40 bg-teal/10 text-teal' : 'border border-danger/40 bg-danger/10 text-danger'
              }`}
            >
              {message.text}
            </div>
          ) : null}

          <Link href="/tickets" className="btn">
            ← 返回工单列表
          </Link>
        </div>
      </div>
    </div>
  )
}
