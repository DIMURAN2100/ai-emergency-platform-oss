/**
 * 将设计文档中的应急流程共性能力注入到各类型 seed 定义：
 * - N2 研判结论分支（确认 / 忽略 / 误报）
 * - 结案确认 / 复盘归档共用字段
 * - T05 小类、急停+隔离双门禁、固件类可跳过急停
 */
import type { FlowDefinition, FlowNodeDef, FormFieldDef } from './flow-defs'

const JUDGE_OPTIONS = ['确认处置', '忽略', '误报'] as const

const T05_SUBTYPES = [
  'T05-A 人身伤害/近伤人',
  'T05-B 运动失控/碰撞风险',
  'T05-C 安全回路/急停失效',
  'T05-D 控制逻辑/程序异常',
  'T05-E 远程劫持/未授权控制',
  'T05-F 固件/供应链漏洞（未爆发）',
  'T05-G 协同作业/人机交互异常',
] as const

function upsertField(fields: FormFieldDef[], field: FormFieldDef): FormFieldDef[] {
  const idx = fields.findIndex((f) => f.key === field.key)
  if (idx >= 0) {
    const next = [...fields]
    next[idx] = { ...next[idx], ...field }
    return next
  }
  return [...fields, field]
}

function ensureJudgeBranch(nodes: FlowNodeDef[]): FlowNodeDef[] {
  const n2 = nodes.find((n) => n.code === 'N2')
  if (!n2) return nodes

  const hasIgnore = nodes.some((n) => n.code === 'N2x_IGNORE')
  const rest = nodes.filter((n) => n.code !== 'N2x_IGNORE' && n.code !== 'N2x_FALSE')
  const n2Idx = rest.findIndex((n) => n.code === 'N2')
  const originalNext = n2.nextCodes.filter((c) => c !== 'N2x_IGNORE' && c !== 'N2x_FALSE')

  rest[n2Idx] = {
    ...rest[n2Idx],
    actions: hasIgnore
      ? rest[n2Idx].actions
      : `${rest[n2Idx].actions}；填写研判结论（确认处置 / 忽略 / 误报）`,
    nextCodes: ['N2x_IGNORE', 'N2x_FALSE', ...originalNext],
  }

  const ignoreNode: FlowNodeDef = {
    code: 'N2x_IGNORE',
    name: '研判忽略结案',
    seq: n2.seq + 1,
    ownerRole: 'expert',
    ownerLabel: '研判专家',
    actions: '研判结论为忽略，流程结束并归档说明',
    isConditional: true,
    conditionExpr: 'field:workflow_result==忽略',
    statusOnEnter: 'closed',
    nextCodes: [],
    backCodes: ['N2'],
  }

  const falseNode: FlowNodeDef = {
    code: 'N2x_FALSE',
    name: '研判误报结案',
    seq: n2.seq + 2,
    ownerRole: 'expert',
    ownerLabel: '研判专家',
    actions: '研判结论为误报，流程结束并归档说明',
    isConditional: true,
    conditionExpr: 'field:workflow_result==误报',
    statusOnEnter: 'closed',
    nextCodes: [],
    backCodes: ['N2'],
  }

  return [...rest, ignoreNode, falseNode].sort((a, b) => a.seq - b.seq)
}

function enrichCommonFields(fields: FormFieldDef[]): FormFieldDef[] {
  let next = fields
  next = upsertField(next, {
    key: 'workflow_result',
    label: '研判结论',
    type: 'select',
    options: [...JUDGE_OPTIONS],
    group: 'risk',
    seq: 5,
    visibleNodes: ['N2', 'N2x_IGNORE', 'N2x_FALSE'],
    requiredNodes: ['N2'],
    hint: '确认处置进入后续节点；忽略/误报直接结案',
  })
  next = upsertField(next, {
    key: 'risk_summary',
    label: '风险摘要',
    type: 'textarea',
    group: 'risk',
    seq: 6,
    visibleNodes: ['N2', 'N3', 'N5', 'N6'],
    requiredNodes: ['N2'],
  })
  next = upsertField(next, {
    key: 'impact_objects',
    label: '影响对象',
    type: 'textarea',
    group: 'risk',
    seq: 7,
    visibleNodes: ['N2', 'N3', 'N5', 'N6'],
    requiredNodes: ['N2'],
  })
  next = upsertField(next, {
    key: 'close_confirm',
    label: '企业/业务是否确认可恢复',
    type: 'bool',
    group: 'retest',
    seq: 900,
    visibleNodes: ['N5', 'N6'],
    requiredNodes: ['N5'],
  })
  next = upsertField(next, {
    key: 'close_opinion',
    label: '结案确认意见',
    type: 'textarea',
    group: 'retest',
    seq: 910,
    visibleNodes: ['N5', 'N6'],
    requiredNodes: ['N5'],
  })
  next = upsertField(next, {
    key: 'review_root_cause',
    label: '根因归类',
    type: 'select',
    options: ['技术缺陷', '配置/权限', '供应链', '操作失误', '外部攻击', '合规缺口', '其他'],
    group: 'retest',
    seq: 920,
    visibleNodes: ['N6', 'N7'],
    requiredNodes: ['N6'],
  })
  next = upsertField(next, {
    key: 'review_lessons',
    label: '经验与改进项',
    type: 'textarea',
    group: 'retest',
    seq: 930,
    visibleNodes: ['N6', 'N7'],
    requiredNodes: ['N6'],
  })
  next = upsertField(next, {
    key: 'satisfaction',
    label: '满意度评分',
    type: 'select',
    options: [
      '1分（很不满意）',
      '2分（不满意）',
      '3分（一般）',
      '4分（满意）',
      '5分（非常满意）',
    ],
    group: 'followup',
    seq: 940,
    visibleNodes: ['N7'],
    requiredNodes: ['N7'],
    hint: '向企业/报告人回访后的综合评分，1–5 分',
  })
  next = upsertField(next, {
    key: 'followup_suggestion',
    label: '回访意见与建议',
    type: 'textarea',
    group: 'followup',
    seq: 950,
    visibleNodes: ['N7'],
    requiredNodes: ['N7'],
    hint: '记录对方反馈、改进建议或未尽事宜',
  })
  return next
}

function enrichT05(def: FlowDefinition): FlowDefinition {
  let nodes = def.flow.nodes.map((n) => ({ ...n }))
  let fields = [...def.fields]

  fields = upsertField(fields, {
    key: 'robot_subtype',
    label: '机器人事件小类',
    type: 'select',
    options: [...T05_SUBTYPES],
    group: 'identity',
    seq: 5,
    visibleNodes: ['*'],
    requiredNodes: ['N1', 'N2'],
    hint: '小类决定门禁与处置侧重点；研判阶段可改判',
  })

  // 接报阶段必填身份信息
  for (const key of ['robot_model', 'robot_sn', 'site_location'] as const) {
    const existing = fields.find((f) => f.key === key)
    if (existing) {
      fields = upsertField(fields, {
        ...existing,
        requiredNodes: Array.from(new Set([...existing.requiredNodes, 'N1'])),
      })
    }
  }

  const gate = nodes.find((n) => n.code === 'N2_5')
  if (gate) {
    const idx = nodes.findIndex((n) => n.code === 'N2_5')
    nodes[idx] = {
      ...gate,
      name: '紧急停机 / 隔离确认',
      isGate: true,
      gateField: 'emergency_stop_done,isolation_done',
      gateMode: 'true',
      gateHint: '人身安全优先：急停与现场隔离均须为「是」；固件漏洞（T05-F）且无现场险情时可跳过本节点',
      isConditional: true,
      conditionExpr: 'field:robot_subtype!=T05-F 固件/供应链漏洞（未爆发）',
      actions: '确认急停已执行、动力已切断、围栏隔离到位（T05-E 另需断远程）',
    }
  }

  fields = upsertField(fields, {
    key: 'emergency_stop_done',
    label: '是否已紧急停机',
    type: 'bool',
    group: 'action',
    seq: 50,
    visibleNodes: ['N2_5', 'N3', 'N4a', 'N4b', 'N4c', 'N5', 'N6'],
    requiredNodes: ['N2_5'],
    hint: '硬卡点：与现场隔离同时满足才能继续',
  })
  fields = upsertField(fields, {
    key: 'isolation_done',
    label: '是否完成现场隔离',
    type: 'bool',
    group: 'action',
    seq: 60,
    visibleNodes: ['N2_5', 'N3', 'N4a', 'N4b', 'N4c', 'N5', 'N6'],
    requiredNodes: ['N2_5'],
    hint: '硬卡点：与紧急停机同时满足才能继续',
  })
  fields = upsertField(fields, {
    key: 'remote_cut_done',
    label: '是否已断远程/断网',
    type: 'bool',
    group: 'action',
    seq: 65,
    visibleNodes: ['N2_5', 'N3', 'N4a', 'N4b', 'N4c', 'N5'],
    requiredNodes: [],
    hint: 'T05-E 远程劫持场景强烈建议勾选',
  })

  return {
    ...def,
    flow: {
      ...def.flow,
      professionalGoal:
        '人身与现场安全优先 → 急停隔离（按小类）→ 专业处置 → 安全恢复验证 → 结案复盘',
      nodes,
    },
    fields,
  }
}

/** 对单套流程定义做设计对齐增强（幂等） */
export function enrichFlowDefinition(def: FlowDefinition): FlowDefinition {
  let nodes = ensureJudgeBranch(def.flow.nodes.map((n) => ({ ...n, nextCodes: [...n.nextCodes], backCodes: [...n.backCodes] })))
  let fields = enrichCommonFields(def.fields.map((f) => ({ ...f })))

  let next: FlowDefinition = {
    ...def,
    flow: { ...def.flow, nodes },
    fields,
  }

  if (def.eventType.code === 'T05') {
    next = enrichT05(next)
    next = {
      ...next,
      flow: { ...next.flow, nodes: ensureJudgeBranch(next.flow.nodes) },
    }
  }

  // 具身类提示：T06/T07 门禁文案强化（不改拓扑）
  if (def.eventType.code === 'T06' || def.eventType.code === 'T07') {
    next = {
      ...next,
      flow: {
        ...next.flow,
        professionalGoal: `${next.flow.professionalGoal}（F-PHY：现场门禁优先）`,
      },
    }
  }

  return next
}

export const FLOW_ENRICH_META = {
  judgeOptions: JUDGE_OPTIONS,
  t05Subtypes: T05_SUBTYPES,
}
