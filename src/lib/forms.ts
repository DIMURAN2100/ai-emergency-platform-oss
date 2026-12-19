/**
 * 表单 / 接报：节点 formIds → 字段；建单字段拆分到 Ticket 列与 extra
 */
import { asStringArray } from './json-utils'
import type { FormFieldLike } from './flow'
import { REPORT_CHANNELS } from './constants'

/** 写入 Ticket 表列的接报键（其余进 extra） */
export const TICKET_COLUMN_KEYS = new Set([
  'reportChannel',
  'reporterName',
  'reporterPhone',
  'reporterOrg',
  'enterpriseName',
  'eventLevel',
  'title',
  'description',
  'impactAssessment',
])

export interface FormBundle {
  code: string
  name: string
  description: string | null
  fields: FormFieldLike[]
}

export function findStartNode<T extends { isStart?: boolean; code: string; seq: number }>(
  nodes: T[],
): T | undefined {
  return nodes.find((n) => n.isStart) ?? nodes.slice().sort((a, b) => a.seq - b.seq)[0]
}

export interface FormDefLike {
  code: string
  name: string
  description: string | null
  fieldKeys: unknown
  fields?: FormFieldLike[]
}

/** 按 fieldKeys（优先）或关联 fields 展开表单字段 */
export function expandFormFields(form: FormDefLike, allFields: FormFieldLike[]): FormFieldLike[] {
  const keys = asStringArray(form.fieldKeys)
  const byKey = new Map(allFields.map((f) => [f.key, f]))
  if (keys.length > 0) {
    return keys.map((k) => byKey.get(k)).filter((f): f is FormFieldLike => Boolean(f))
  }
  return (form.fields ?? []).slice().sort((a, b) => a.seq - b.seq)
}

/** 解析节点绑定的表单包；无 formIds 时回退：visible/required 含该节点的字段合成一包 */
export function resolveNodeForms(
  nodeCode: string,
  formIds: unknown,
  allForms: FormDefLike[],
  allFields: FormFieldLike[],
): FormBundle[] {
  const ids = asStringArray(formIds)
  if (ids.length > 0) {
    const byCode = new Map(allForms.map((f) => [f.code, f]))
    return ids
      .map((code) => byCode.get(code))
      .filter((f): f is FormDefLike => Boolean(f))
      .map((f) => ({
        code: f.code,
        name: f.name,
        description: f.description,
        fields: expandFormFields(f, allFields),
      }))
  }

  const fields = allFields.filter((f) => {
    const vis = asStringArray(f.visibleNodes)
    const req = asStringArray(f.requiredNodes)
    return vis.includes('*') || vis.includes(nodeCode) || req.includes(nodeCode) || req.includes('*')
  })
  if (fields.length === 0) return []
  return [
    {
      code: `_node_${nodeCode}`,
      name: '本节点表单',
      description: null,
      fields: fields.sort((a, b) => a.seq - b.seq),
    },
  ]
}

export function flattenFormFields(forms: FormBundle[]): FormFieldLike[] {
  const seen = new Set<string>()
  const out: FormFieldLike[] = []
  for (const form of forms) {
    for (const field of form.fields) {
      if (seen.has(field.key)) continue
      seen.add(field.key)
      out.push(field)
    }
  }
  return out
}

/** 从回访字段解析 1–5 分（支持数字或「5分（非常满意）」） */
export function parseSatisfactionScore(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5) {
    return value
  }
  if (typeof value === 'string') {
    const m = /^([1-5])/.exec(value.trim())
    if (m) return Number(m[1])
  }
  return null
}

export function splitIntakeValues(values: Record<string, unknown>): {
  columns: {
    reportChannel: string
    reporterName: string
    reporterPhone: string
    reporterOrg?: string
    enterpriseName: string
    eventLevel: number
    title: string
    description: string
    impactAssessment?: string
  }
  extra: Record<string, unknown>
} {
  const extra: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(values)) {
    if (!TICKET_COLUMN_KEYS.has(k)) extra[k] = v
  }

  const levelRaw = values.eventLevel
  const eventLevel =
    typeof levelRaw === 'number'
      ? levelRaw
      : Number.parseInt(String(levelRaw ?? '2'), 10)

  return {
    columns: {
      reportChannel: String(values.reportChannel ?? 'phone'),
      reporterName: String(values.reporterName ?? ''),
      reporterPhone: String(values.reporterPhone ?? ''),
      reporterOrg: values.reporterOrg ? String(values.reporterOrg) : undefined,
      enterpriseName: String(values.enterpriseName ?? ''),
      eventLevel: Number.isFinite(eventLevel) ? Math.min(4, Math.max(1, eventLevel)) : 2,
      title: String(values.title ?? ''),
      description: String(values.description ?? ''),
      impactAssessment: values.impactAssessment ? String(values.impactAssessment) : undefined,
    },
    extra,
  }
}

export function validateRequiredFields(
  fields: FormFieldLike[],
  values: Record<string, unknown>,
  nodeCode: string,
): string[] {
  const errors: string[] = []
  for (const field of fields) {
    const req = asStringArray(field.requiredNodes)
    if (!req.includes(nodeCode) && !req.includes('*')) continue
    const v = values[field.key]
    const empty =
      v === undefined ||
      v === null ||
      v === '' ||
      (typeof v === 'string' && v.trim() === '')
    if (empty) errors.push(`请填写：${field.label}`)
  }
  return errors
}

/** 种子用：各类型共用的接报基础字段定义 */
export function commonIntakeFieldDefs(eventTypeCode: string) {
  return [
    {
      key: 'reportChannel',
      label: '接报渠道',
      type: 'select' as const,
      options: REPORT_CHANNELS.map((c) => c.key),
      group: 'identity' as const,
      seq: 1,
      visibleNodes: ['N1'],
      requiredNodes: ['N1'],
      hint: REPORT_CHANNELS.map((c) => `${c.key}=${c.label}`).join('；'),
    },
    {
      key: 'eventLevel',
      label: '响应级别',
      type: 'select' as const,
      options: ['1', '2', '3', '4'],
      group: 'risk' as const,
      seq: 2,
      visibleNodes: ['N1', 'N2'],
      requiredNodes: ['N1'],
      hint: '1特别重大 / 2重大 / 3较大 / 4一般',
    },
    {
      key: 'enterpriseName',
      label: '涉事企业',
      type: 'text' as const,
      group: 'identity' as const,
      seq: 3,
      visibleNodes: ['N1'],
      requiredNodes: ['N1'],
    },
    {
      key: 'reporterName',
      label: '报告人',
      type: 'text' as const,
      group: 'identity' as const,
      seq: 4,
      visibleNodes: ['N1'],
      requiredNodes: ['N1'],
    },
    {
      key: 'reporterPhone',
      label: '联系电话',
      type: 'text' as const,
      group: 'identity' as const,
      seq: 5,
      visibleNodes: ['N1'],
      requiredNodes: ['N1'],
    },
    {
      key: 'title',
      label: '事件标题',
      type: 'text' as const,
      group: 'identity' as const,
      seq: 6,
      visibleNodes: ['N1'],
      requiredNodes: ['N1'],
    },
    {
      key: 'description',
      label: '事件描述',
      type: 'textarea' as const,
      group: 'risk' as const,
      seq: 7,
      visibleNodes: ['N1'],
      requiredNodes: ['N1'],
    },
    {
      key: 'impactAssessment',
      label: '初步影响评估',
      type: 'textarea' as const,
      group: 'risk' as const,
      seq: 8,
      visibleNodes: ['N1'],
      requiredNodes: [],
    },
  ].map((f) => ({ ...f, _eventTypeCode: eventTypeCode }))
}

/** 遗留总类 T05（方式 B）节点 → 表单；新建工单请用 T05-A…G */
export const T05_NODE_FORMS: Record<string, string[]> = {
  N1: ['F-COMMON-01', 'F-T05-BASE'],
  N2: ['F-T05-JUDGE', 'F-T05-BASE'],
  N2_5: ['F-T05-ESTOP'],
  N3: ['F-T05-HANDLE'],
  N4a: ['F-T05-HANDLE'],
  N4b: ['F-T05-HANDLE'],
  N4c: ['F-T05-RETEST'],
  N5: ['F-T05-CLOSE'],
  N6: ['F-T05-REVIEW'],
  N7: ['F-T05-FOLLOWUP'],
}

export const T05_FORM_SPECS: Array<{
  code: string
  name: string
  description: string
  fieldKeys: string[]
}> = [
  {
    code: 'F-COMMON-01',
    name: '工单接报基础表',
    description: '渠道、级别、企业、报告人、标题描述',
    fieldKeys: [
      'reportChannel',
      'eventLevel',
      'enterpriseName',
      'reporterName',
      'reporterPhone',
      'title',
      'description',
      'impactAssessment',
    ],
  },
  {
    code: 'F-T05-BASE',
    name: '机器人身份表',
    description: '小类、型号、序列号、现场位置、伤人风险',
    fieldKeys: ['robot_subtype', 'robot_model', 'robot_sn', 'site_location', 'injury_risk'],
  },
  {
    code: 'F-T05-JUDGE',
    name: '研判定级表',
    description: '研判结论与风险摘要',
    fieldKeys: ['workflow_result', 'risk_summary', 'impact_objects', 'robot_subtype', 'injury_risk'],
  },
  {
    code: 'F-T05-ESTOP',
    name: '急停隔离确认表',
    description: '急停、隔离、断远程门禁',
    fieldKeys: ['emergency_stop_done', 'isolation_done', 'remote_cut_done'],
  },
  {
    code: 'F-T05-HANDLE',
    name: '处置与取证表',
    description: '控制系统审计与处置结论',
    fieldKeys: ['control_system_audit'],
  },
  {
    code: 'F-T05-RETEST',
    name: '安全复测表',
    description: '安全恢复验证',
    fieldKeys: ['safety_retest_pass'],
  },
  {
    code: 'F-T05-CLOSE',
    name: '结案确认表',
    description: '企业确认可恢复',
    fieldKeys: ['close_confirm', 'close_opinion'],
  },
  {
    code: 'F-T05-REVIEW',
    name: '复盘归档表',
    description: '根因与改进项',
    fieldKeys: ['review_root_cause', 'review_lessons'],
  },
  {
    code: 'F-T05-FOLLOWUP',
    name: '回访评价表',
    description: '满意度评分与意见建议',
    fieldKeys: ['satisfaction', 'followup_suggestion'],
  },
]

export {
  isT05SubtypeCode,
  t05SubtypeFormSpecs,
  t05SubtypeNodeForms,
  T05_SUBTYPE_META,
} from './t05-subtype-defs'
