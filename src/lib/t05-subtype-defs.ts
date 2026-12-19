/**
 * 方式 A：机器人 T05-A…G 各建独立事件类型 / 流程 / 表单包
 * （对齐 docs/十二类T01-T12-可导入/机器人T05-可导入）
 */
import type { FlowDefinition, FlowNodeDef, FormFieldDef } from './flow-defs'

export const T05_SUBTYPE_META = [
  {
    letter: 'A',
    code: 'T05-A',
    name: '机器人-人身伤害',
    short: '人身伤害/近伤人',
    goal: '强制急停 → 医疗安监协同 → 专业处置验证 → 结案复盘',
    hasEstop: true,
    hasMedical: true,
    hasRemoteCut: false,
  },
  {
    letter: 'B',
    code: 'T05-B',
    name: '机器人-运动失控',
    short: '运动失控/碰撞风险',
    goal: '急停隔离 → 轨迹/安全区处置 → 点动验证 → 结案复盘',
    hasEstop: true,
    hasMedical: false,
    hasRemoteCut: false,
  },
  {
    letter: 'C',
    code: 'T05-C',
    name: '机器人-安全回路失效',
    short: '安全回路/急停失效',
    goal: '物理断电隔离 → 安全回路审计 → 禁止带病复产 → 结案复盘',
    hasEstop: true,
    hasMedical: false,
    hasRemoteCut: false,
  },
  {
    letter: 'D',
    code: 'T05-D',
    name: '机器人-控制逻辑异常',
    short: '控制逻辑/程序异常',
    goal: '急停 → 程序回退与联锁恢复 → 功能验证 → 结案复盘',
    hasEstop: true,
    hasMedical: false,
    hasRemoteCut: false,
  },
  {
    letter: 'E',
    code: 'T05-E',
    name: '机器人-远程劫持',
    short: '远程劫持/未授权控制',
    goal: '急停+断远程 → 账号溯源加固 → 验证 → 结案复盘',
    hasEstop: true,
    hasMedical: false,
    hasRemoteCut: true,
  },
  {
    letter: 'F',
    code: 'T05-F',
    name: '机器人-固件漏洞',
    short: '固件/供应链漏洞（未爆发）',
    goal: '无现场险情可跳过急停 → 漏洞评估补丁 → 存量排查 → 结案复盘',
    hasEstop: false,
    hasMedical: false,
    hasRemoteCut: false,
  },
  {
    letter: 'G',
    code: 'T05-G',
    name: '机器人-人机交互异常',
    short: '协同作业/人机交互异常',
    goal: '急停/降速 → 力控与安全距离验证 → 结案复盘',
    hasEstop: true,
    hasMedical: false,
    hasRemoteCut: false,
  },
] as const

export type T05Letter = (typeof T05_SUBTYPE_META)[number]['letter']

export function isT05SubtypeCode(code: string): boolean {
  return /^T05-[A-G]$/.test(code)
}

export function formPrefix(letter: string): string {
  return `F-T05${letter}`
}

/** 某小类节点 → 表单 code 列表 */
export function t05SubtypeNodeForms(letter: string, hasMedical: boolean): Record<string, string[]> {
  const p = formPrefix(letter)
  const map: Record<string, string[]> = {
    N1: [`${p}-COMMON`, `${p}-BASE`],
    N2: [`${p}-JUDGE`, `${p}-BASE`],
    N2_5: [`${p}-ESTOP`],
    N3: [`${p}-HANDLE`],
    N3_MED: [`${p}-MEDICAL`],
    N4: [`${p}-HANDLE`],
    N4a: [`${p}-HANDLE`],
    N4b: [`${p}-HANDLE`],
    N4c: [`${p}-RETEST`],
    N5: [`${p}-CLOSE`],
    N6: [`${p}-REVIEW`],
    N7: [`${p}-FOLLOWUP`],
  }
  if (!hasMedical) delete map.N3_MED
  return map
}

export function t05SubtypeFormSpecs(letter: string, hasMedical: boolean, hasRemoteCut: boolean) {
  const p = formPrefix(letter)
  const specs: Array<{ code: string; name: string; description: string; fieldKeys: string[] }> = [
    {
      code: `${p}-COMMON`,
      name: `工单接报基础表（${letter}）`,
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
      code: `${p}-BASE`,
      name: `机器人身份表（${letter}）`,
      description: '型号、序列号、现场位置、形态',
      fieldKeys: ['robot_model', 'robot_sn', 'site_location', 'robot_form', 'injury_risk'],
    },
    {
      code: `${p}-JUDGE`,
      name: `研判定级表（${letter}）`,
      description: '研判结论与风险摘要',
      fieldKeys: ['workflow_result', 'risk_summary', 'impact_objects', 'injury_risk'],
    },
    {
      code: `${p}-ESTOP`,
      name: hasRemoteCut ? `急停断远程确认表（${letter}）` : `急停隔离确认表（${letter}）`,
      description: hasRemoteCut ? '急停、隔离、断远程' : '急停与隔离门禁',
      fieldKeys: hasRemoteCut
        ? ['emergency_stop_done', 'isolation_done', 'remote_cut_done']
        : ['emergency_stop_done', 'isolation_done'],
    },
    {
      code: `${p}-HANDLE`,
      name: `专业处置表（${letter}）`,
      description: '小类专业处置与取证',
      fieldKeys: handleFieldKeys(letter),
    },
    {
      code: `${p}-RETEST`,
      name: `安全复测表（${letter}）`,
      description: '安全恢复验证',
      fieldKeys: ['safety_retest_pass', 'dispose_result'],
    },
    {
      code: `${p}-CLOSE`,
      name: `结案确认表（${letter}）`,
      description: '企业确认可恢复',
      fieldKeys: ['close_confirm', 'close_opinion'],
    },
    {
      code: `${p}-REVIEW`,
      name: `复盘归档表（${letter}）`,
      description: '根因与改进项',
      fieldKeys: ['review_root_cause', 'review_lessons'],
    },
    {
      code: `${p}-FOLLOWUP`,
      name: `回访评价表（${letter}）`,
      description: '满意度评分与意见建议',
      fieldKeys: ['satisfaction', 'followup_suggestion'],
    },
  ]
  if (hasMedical) {
    specs.splice(4, 0, {
      code: `${p}-MEDICAL`,
      name: '医疗安监协同表（A）',
      description: '伤情、医疗、安监介入',
      fieldKeys: ['injury_detail', 'medical_done', 'safety_supervision', 'isolation_radius'],
    })
  }
  return specs
}

function handleFieldKeys(letter: string): string[] {
  const common = ['control_system_audit', 'dispose_result']
  switch (letter) {
    case 'A':
      return [...common, 'injury_detail', 'isolation_radius']
    case 'B':
      return [...common, 'runaway_symptom', 'collision_target', 'safety_zone_ok']
    case 'C':
      return [...common, 'failed_component', 'loop_test_result', 'power_cut_done']
    case 'D':
      return [...common, 'program_version', 'change_ticket_no', 'interlock_restored']
    case 'E':
      return [...common, 'abnormal_account', 'log_summary', 'patch_version']
    case 'F':
      return [...common, 'cve_id', 'cvss_score', 'affected_models', 'flash_coverage']
    case 'G':
      return [...common, 'force_sensor_ok', 'collab_mode_status']
    default:
      return common
  }
}

function baseIdentityFields(): FormFieldDef[] {
  return [
    {
      key: 'robot_model',
      label: '机器人型号',
      type: 'text',
      group: 'identity',
      seq: 10,
      visibleNodes: ['*'],
      requiredNodes: ['N1'],
    },
    {
      key: 'robot_sn',
      label: '序列号 / 资产号',
      type: 'text',
      group: 'identity',
      seq: 20,
      visibleNodes: ['*'],
      requiredNodes: ['N1'],
    },
    {
      key: 'site_location',
      label: '现场位置',
      type: 'text',
      group: 'identity',
      seq: 30,
      visibleNodes: ['*'],
      requiredNodes: ['N1'],
      hint: '厂区/车间/工位',
    },
    {
      key: 'robot_form',
      label: '机器人形态',
      type: 'select',
      options: ['工业臂', '移动机器人', '协作机器人', '人形', '其他'],
      group: 'identity',
      seq: 35,
      visibleNodes: ['N1', 'N2'],
      requiredNodes: ['N1'],
    },
    {
      key: 'injury_risk',
      label: '伤人风险等级',
      type: 'select',
      options: ['已发生伤害', '高（存在人员暴露）', '中（区域内有人经过）', '低（无人区域）'],
      group: 'risk',
      seq: 40,
      visibleNodes: ['*'],
      requiredNodes: ['N2'],
    },
  ]
}

function estopFields(hasRemoteCut: boolean): FormFieldDef[] {
  const fields: FormFieldDef[] = [
    {
      key: 'emergency_stop_done',
      label: '是否已紧急停机',
      type: 'bool',
      group: 'action',
      seq: 50,
      visibleNodes: ['N2_5', 'N3', 'N3_MED', 'N4', 'N4a', 'N4b', 'N4c', 'N5'],
      requiredNodes: ['N2_5'],
      hint: '硬卡点',
    },
    {
      key: 'isolation_done',
      label: '是否完成现场隔离',
      type: 'bool',
      group: 'action',
      seq: 60,
      visibleNodes: ['N2_5', 'N3', 'N3_MED', 'N4', 'N4a', 'N4b', 'N4c', 'N5'],
      requiredNodes: ['N2_5'],
    },
  ]
  if (hasRemoteCut) {
    fields.push({
      key: 'remote_cut_done',
      label: '是否已断远程/断网',
      type: 'bool',
      group: 'action',
      seq: 65,
      visibleNodes: ['N2_5', 'N3', 'N4', 'N4c', 'N5'],
      requiredNodes: ['N2_5'],
      hint: '远程劫持场景必填',
    })
  }
  return fields
}

function specialtyFields(letter: string): FormFieldDef[] {
  const keys = handleFieldKeys(letter)
  const labels: Record<string, { label: string; type: FormFieldDef['type']; options?: string[] }> = {
    control_system_audit: { label: '处置/审计结论', type: 'textarea' },
    dispose_result: {
      label: '处置验证结果',
      type: 'select',
      options: ['已处置/验证通过', '未完成需回研判'],
    },
    injury_detail: { label: '伤情说明', type: 'textarea' },
    isolation_radius: { label: '隔离半径/范围', type: 'text' },
    medical_done: { label: '是否已医疗处置', type: 'bool' },
    safety_supervision: { label: '安监是否介入', type: 'bool' },
    runaway_symptom: { label: '失控现象', type: 'textarea' },
    collision_target: { label: '碰撞对象', type: 'text' },
    safety_zone_ok: { label: '安全区/速度是否恢复', type: 'bool' },
    failed_component: { label: '失效部件', type: 'text' },
    loop_test_result: { label: '回路测试结果', type: 'textarea' },
    power_cut_done: { label: '是否已物理断电', type: 'bool' },
    program_version: { label: '程序版本', type: 'text' },
    change_ticket_no: { label: '变更单号', type: 'text' },
    interlock_restored: { label: '联锁是否恢复', type: 'bool' },
    abnormal_account: { label: '异常账号', type: 'text' },
    log_summary: { label: '日志摘要', type: 'textarea' },
    patch_version: { label: '补丁/固件版本', type: 'text' },
    cve_id: { label: '漏洞编号', type: 'text' },
    cvss_score: { label: 'CVSS', type: 'text' },
    affected_models: { label: '影响机型清单', type: 'textarea' },
    flash_coverage: { label: '刷写覆盖率', type: 'text' },
    force_sensor_ok: { label: '力控/接近感应测试通过', type: 'bool' },
    collab_mode_status: { label: '协作模式状态', type: 'text' },
    safety_retest_pass: { label: '安全恢复验证是否通过', type: 'bool' },
  }

  let seq = 100
  return keys.map((key) => {
    const meta = labels[key] ?? { label: key, type: 'text' as const }
    const nodes =
      key === 'safety_retest_pass' || key === 'dispose_result'
        ? ['N4c', 'N5', 'N6']
        : key.startsWith('medical') || key === 'injury_detail' || key === 'safety_supervision'
          ? ['N3_MED', 'N4', 'N5']
          : ['N4', 'N4a', 'N4b', 'N4c', 'N5', 'N6']
    seq += 10
    return {
      key,
      label: meta.label,
      type: meta.type,
      options: meta.options,
      group: key === 'safety_retest_pass' || key === 'dispose_result' ? ('retest' as const) : ('action' as const),
      seq,
      visibleNodes: nodes,
      requiredNodes:
        key === 'control_system_audit' || key === 'dispose_result' || key === 'safety_retest_pass'
          ? [key === 'safety_retest_pass' || key === 'dispose_result' ? 'N4c' : 'N4']
          : [],
    }
  })
}

function buildNodes(meta: (typeof T05_SUBTYPE_META)[number]): FlowNodeDef[] {
  const afterJudge = meta.hasEstop ? 'N2_5' : 'N3'
  const afterEstop = meta.hasMedical ? 'N3_MED' : 'N3'

  const nodes: FlowNodeDef[] = [
    {
      code: 'N1',
      name: '应急接报发起',
      seq: 10,
      ownerRole: 'duty',
      ownerLabel: '值班员',
      actions: '填写接报表与机器人身份信息',
      slaMinutes: 30,
      statusOnEnter: 'pending_accept',
      nextCodes: ['N2'],
      backCodes: [],
      isStart: true,
    },
    {
      code: 'N2',
      name: '研判分级',
      seq: 20,
      ownerRole: 'expert',
      ownerLabel: '机器人安全专家',
      actions: `定级；本类型为 ${meta.short}；确认处置或忽略/误报`,
      slaFromLevel: true,
      statusOnEnter: 'assessing',
      nextCodes: [afterJudge],
      backCodes: ['N1'],
    },
  ]

  if (meta.hasEstop) {
    nodes.push({
      code: 'N2_5',
      name: meta.hasRemoteCut ? '急停/隔离/断远程确认' : '急停隔离确认',
      seq: 25,
      ownerRole: 'handler',
      ownerLabel: '企业现场负责人 + 专家复核',
      actions: meta.hasRemoteCut
        ? '确认急停、现场隔离、断远程均已完成'
        : '确认急停已执行、动力切断、围栏隔离到位',
      slaMinutes: 60,
      isGate: true,
      gateField: meta.hasRemoteCut
        ? 'emergency_stop_done,isolation_done,remote_cut_done'
        : 'emergency_stop_done,isolation_done',
      gateMode: 'true',
      gateHint: '未完成门禁不得进入深度处置',
      statusOnEnter: 'handling',
      nextCodes: [afterEstop],
      backCodes: ['N2'],
    })
  }

  if (meta.hasMedical) {
    nodes.push({
      code: 'N3_MED',
      name: '医疗安监协同',
      seq: 28,
      ownerRole: 'handler',
      ownerLabel: '现场安全员',
      actions: '记录伤情、医疗与安监协同情况',
      slaMinutes: 120,
      statusOnEnter: 'handling',
      nextCodes: ['N4'],
      backCodes: ['N2_5'],
    })
  }

  nodes.push(
    {
      code: 'N3',
      name: '响应分派',
      seq: 30,
      ownerRole: 'duty',
      ownerLabel: '值班员',
      actions: '分派现场/远程组，通知厂商（如需）',
      slaFromLevel: true,
      statusOnEnter: 'handling',
      nextCodes: ['N4'],
      backCodes: meta.hasEstop ? (meta.hasMedical ? ['N3_MED'] : ['N2_5']) : ['N2'],
    },
    {
      code: 'N4',
      name: '专业处置与取证',
      seq: 40,
      ownerRole: 'handler',
      ownerLabel: letterOwner(meta.letter),
      actions: `${meta.short} 专项处置与证据保全`,
      slaMinutes: 1440,
      statusOnEnter: 'handling',
      nextCodes: ['N4c'],
      backCodes: ['N3'],
    },
    {
      code: 'N4c',
      name: '安全恢复验证',
      seq: 60,
      ownerRole: 'expert',
      ownerLabel: '机器人安全专家',
      actions: '复测安全功能；未通过退回处置',
      slaMinutes: 480,
      isGate: true,
      gateField: 'safety_retest_pass',
      gateMode: 'true',
      gateHint: '验证未通过不得结案',
      statusOnEnter: 'handling',
      nextCodes: ['N5'],
      backCodes: ['N4'],
    },
    {
      code: 'N5',
      name: '结案确认',
      seq: 70,
      ownerRole: 'enterprise',
      ownerLabel: '企业现场负责人',
      actions: '确认可安全恢复运行',
      slaMinutes: 1440,
      statusOnEnter: 'awaiting_confirm',
      nextCodes: ['N6'],
      backCodes: ['N4', 'N4c'],
    },
    {
      code: 'N6',
      name: '复盘归档',
      seq: 80,
      ownerRole: 'expert',
      ownerLabel: '研判专家',
      actions: '根因归类与改进项入库',
      slaMinutes: 14400,
      statusOnEnter: 'reviewing',
      nextCodes: ['N7'],
      backCodes: [],
    },
    {
      code: 'N7',
      name: '回访评价',
      seq: 90,
      ownerRole: 'duty',
      ownerLabel: '值班员',
      actions: '满意度回访',
      slaMinutes: 7200,
      isConditional: true,
      conditionExpr: 'level<=3',
      statusOnEnter: 'awaiting_followup',
      nextCodes: [],
      backCodes: [],
    },
  )

  // A：分派后可进医疗已在 N3_MED→N4；N3 在 A 场景可被跳过——接在医疗后直接 N4
  // 上面 N3_MED → N4，同时保留 N3 供非医疗路径；A 的 N2_5 → N3_MED，不经过 N3
  if (meta.hasMedical) {
    const n3 = nodes.find((n) => n.code === 'N3')
    if (n3) {
      // A 仍保留 N3 供回退，但主路径不经过：从 N3_MED 已到 N4
      n3.backCodes = ['N3_MED']
    }
  }

  // F：无急停时 N3 的 back 指向 N2
  if (!meta.hasEstop) {
    const n3 = nodes.find((n) => n.code === 'N3')
    if (n3) n3.backCodes = ['N2']
  }

  return nodes.sort((a, b) => a.seq - b.seq)
}

function letterOwner(letter: string): string {
  switch (letter) {
    case 'E':
      return '控制系统工程师 / 网安'
    case 'F':
      return '固件工程师'
    case 'C':
    case 'D':
      return '控制系统工程师'
    default:
      return '现场安全员 / 机器人安全专家'
  }
}

function buildOne(meta: (typeof T05_SUBTYPE_META)[number]): FlowDefinition {
  const letter = meta.letter
  const seqBase = 50 + (letter.charCodeAt(0) - 'A'.charCodeAt(0)) // 50–56，排在 T05=5 之后展示可再调
  const fields: FormFieldDef[] = [
    ...baseIdentityFields(),
    ...(meta.hasEstop ? estopFields(meta.hasRemoteCut) : []),
    ...specialtyFields(letter),
    {
      key: 'safety_retest_pass',
      label: '安全恢复验证是否通过',
      type: 'bool',
      group: 'retest',
      seq: 200,
      visibleNodes: ['N4c', 'N5', 'N6'],
      requiredNodes: ['N4c'],
    },
  ]

  if (meta.hasMedical) {
    fields.push(
      {
        key: 'injury_detail',
        label: '伤情说明',
        type: 'textarea',
        group: 'action',
        seq: 110,
        visibleNodes: ['N3_MED', 'N4', 'N5'],
        requiredNodes: ['N3_MED'],
      },
      {
        key: 'medical_done',
        label: '是否已医疗处置',
        type: 'bool',
        group: 'action',
        seq: 111,
        visibleNodes: ['N3_MED', 'N4', 'N5'],
        requiredNodes: ['N3_MED'],
      },
      {
        key: 'safety_supervision',
        label: '安监是否介入',
        type: 'bool',
        group: 'action',
        seq: 112,
        visibleNodes: ['N3_MED', 'N4', 'N5'],
        requiredNodes: ['N3_MED'],
      },
      {
        key: 'isolation_radius',
        label: '隔离半径/范围',
        type: 'text',
        group: 'action',
        seq: 113,
        visibleNodes: ['N3_MED', 'N4', 'N5'],
        requiredNodes: [],
      },
    )
  }

  // 去重 key
  const byKey = new Map<string, FormFieldDef>()
  for (const f of fields) byKey.set(f.key, f)

  return {
    eventType: {
      id: meta.code,
      code: meta.code,
      name: meta.name,
      seq: seqBase,
      coreCapability: `机器人·${meta.short}`,
      expertRoles: ['机器人安全专家', '控制系统工程师', '现场安全员', '值班员', '企业现场负责人'],
      onsiteRequired: meta.letter === 'F' ? 'conditional' : 'level12',
    },
    flow: {
      code: `FLOW-ROBOT-${letter}`,
      name: `${meta.name}应急流程`,
      professionalGoal: meta.goal,
      nodes: buildNodes(meta),
    },
    fields: [...byKey.values()].sort((a, b) => a.seq - b.seq),
  }
}

export function buildT05SubtypeDefinitions(): FlowDefinition[] {
  return T05_SUBTYPE_META.map(buildOne)
}
