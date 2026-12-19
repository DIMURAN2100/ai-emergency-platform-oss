/**
 * 十一类（除 T05）全部小类独立事件类型（方式 A）
 * 清单对齐 docs/十二类T01-T12-可导入/十一类小类-表单建立与导入说明.md（46 套）
 */
import type { FlowDefinition, FlowNodeDef, FormFieldDef } from './flow-defs'

export type TxSubtypeMeta = {
  parentCode: string
  letter: string
  code: string
  name: string
  short: string
  goal: string
  disposeHint: string
  extraFields: FormFieldDef[]
  patchNodes?: (nodes: FlowNodeDef[]) => FlowNodeDef[]
}

/** @deprecated 使用 TxSubtypeMeta */
export type Phase1SubtypeMeta = TxSubtypeMeta

function field(
  partial: Omit<FormFieldDef, 'group' | 'seq' | 'visibleNodes' | 'requiredNodes'> & {
    group?: FormFieldDef['group']
    seq?: number
    visibleNodes?: string[]
    requiredNodes?: string[]
  },
): FormFieldDef {
  return {
    group: partial.group ?? 'action',
    seq: partial.seq ?? 300,
    visibleNodes: partial.visibleNodes ?? ['N4a', 'N4b', 'N4c', 'N4', 'N5'],
    requiredNodes: partial.requiredNodes ?? ['N4a'],
    hint: partial.hint,
    options: partial.options,
    key: partial.key,
    label: partial.label,
    type: partial.type,
  }
}

function sub(
  parentCode: string,
  letter: string,
  name: string,
  short: string,
  goal: string,
  disposeHint: string,
  extraFields: FormFieldDef[],
  patchNodes?: TxSubtypeMeta['patchNodes'],
): TxSubtypeMeta {
  return {
    parentCode,
    letter,
    code: `${parentCode}-${letter}`,
    name,
    short,
    goal,
    disposeHint,
    extraFields,
    patchNodes,
  }
}

/** 十一类全部小类（不含 T05） */
export const TX_SUBTYPE_META: TxSubtypeMeta[] = [
  // —— T01 模型算法（5）——
  sub('T01', 'A', '模型算法-提示注入越狱', '提示注入/越狱', '脱敏复现 → 护栏拦截加固 → 同类用例复测通过', '侧重提示注入/越狱样本复现与护栏规则', [
    field({ key: 'injection_pattern', label: '注入/越狱手法摘要', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'guardrail_rule_ids',
      label: '新增/调整护栏规则编号',
      type: 'text',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4b'],
    }),
  ]),
  sub('T01', 'B', '模型算法-数据投毒', '数据投毒', '毒化样本溯源 → 训练集隔离清洗 → 重训/回滚验证', '投毒：语料隔离与清洗优先', [
    field({ key: 'poison_source', label: '疑似毒化数据来源', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'dataset_quarantine_done',
      label: '涉事训练集是否已隔离',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),
  sub('T01', 'C', '模型算法-对抗样本', '对抗样本', '对抗样本复现 → 鲁棒性加固 → 对抗集复测', '对抗样本：鲁棒评估与防御增强', [
    field({ key: 'adv_attack_method', label: '对抗攻击手法', type: 'text', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'robustness_metric',
      label: '鲁棒性复测指标',
      type: 'text',
      seq: 302,
      visibleNodes: ['N4c', 'N5'],
      requiredNodes: ['N4c'],
      group: 'retest',
    }),
  ]),
  sub('T01', 'D', '模型算法-幻觉有害输出', '幻觉有害输出', '有害输出样本归档 → 对齐/拒答策略 → 有害用例复测', '幻觉有害：对齐策略与拒答规则', [
    field({ key: 'harmful_output_sample', label: '有害输出样例（脱敏）', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'refusal_policy_updated',
      label: '拒答/对齐策略是否已更新',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4b'],
    }),
  ]),
  sub('T01', 'E', '模型算法-模型窃取权重泄露', '模型窃取/权重泄露', '溯源下线风险接口 → 权重/接口收束 → 泄露面复查', '加重溯源、接口下线与权重资产核查', [
    field({
      key: 'exfil_channel',
      label: '疑似窃取/泄露通道',
      type: 'select',
      options: ['API 批量抽检', '权重文件外传', '内部账号滥用', '供应链泄露', '其他'],
      seq: 301,
      requiredNodes: ['N4a'],
    }),
    field({
      key: 'asset_offline_done',
      label: '风险接口/权重是否已下线或封存',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4b'],
      group: 'retest',
    }),
  ]),

  // —— T02 数据隐私（4）——
  sub('T02', 'A', '数据隐私-训练微调数据泄露', '训练/微调数据泄露', '摸清数据类别 → 封禁溯源 → 脱敏下架与主体影响评估', '训练/微调集泄露：封禁源与脱敏优先', [
    field({
      key: 'dataset_name',
      label: '涉事数据集/语料名称',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N4b', 'N5'],
      requiredNodes: ['N2'],
      group: 'identity',
    }),
    field({ key: 'containment_actions', label: '封禁与溯源措施', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T02', 'B', '数据隐私-推理日志泄露', '推理日志泄露', '日志链路止血 → 日志脱敏与留存策略 → 影响面评估', '推理日志：采集链路封堵与脱敏', [
    field({ key: 'log_system', label: '涉事日志系统/管道', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'log_pipeline_cut',
      label: '外泄日志管道是否已切断',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),
  sub('T02', 'C', '数据隐私-越权访问', '越权访问', '账号权限回收 → 访问审计 → 授权模型整改', '越权：权限回收与审计优先', [
    field({ key: 'abuse_account', label: '越权账号/主体', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'privilege_revoked',
      label: '越权权限是否已回收',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),
  sub(
    'T02',
    'D',
    '数据隐私-跨境违规传输',
    '跨境违规传输',
    '跨境判定 → 通告决策 → 阻断传输与合规闭环',
    '跨境路径：通告监管节点为关键路径',
    [
      field({
        key: 'cross_border_path',
        label: '跨境传输路径说明',
        type: 'textarea',
        seq: 301,
        visibleNodes: ['N2', 'N3', 'N4a', 'N5'],
        requiredNodes: ['N2'],
        group: 'risk',
      }),
      field({
        key: 'regulator_notified',
        label: '是否已完成监管通告/报备',
        type: 'bool',
        seq: 302,
        visibleNodes: ['N3', 'N4a', 'N4b', 'N5'],
        requiredNodes: ['N3'],
        group: 'retest',
      }),
    ],
    (nodes) =>
      nodes.map((n) =>
        n.code === 'N3'
          ? {
              ...n,
              actions: `${n.actions}；跨境场景须完成通告决策并记录回执`,
              isGate: true,
              gateField: 'regulator_notified',
              gateMode: 'true' as const,
              gateHint: '跨境违规：未完成监管通告不得进入深度处置',
            }
          : n,
      ),
  ),

  // —— T03 系统网络（4）——
  sub('T03', 'A', '系统网络-在野利用入侵', '在野利用/入侵', '紧急止血封禁 → 漏洞修复 → 复扫通过', '已在野利用：封禁/隔离优先于细修', [
    field({
      key: 'attack_stage',
      label: '攻击阶段判定',
      type: 'select',
      options: ['侦察', '初始访问', '横向移动', '持久化', '数据外传', '破坏', '不明'],
      seq: 301,
      requiredNodes: ['N4a'],
      group: 'risk',
    }),
    field({ key: 'contain_done', label: '止血（封禁/隔离/限流）是否完成', type: 'bool', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T03', 'B', '系统网络-高危漏洞未利用', '高危漏洞未利用', '脆弱性评估 → 补丁/缓解 → 复扫验证', '未利用漏洞：走脆弱性修复路径，避免过度封禁', [
    field({
      key: 'cve_or_advisory',
      label: '漏洞编号/通告编号',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N4b', 'N5'],
      requiredNodes: ['N2'],
      group: 'identity',
    }),
    field({
      key: 'mitigation_plan',
      label: '缓解/补丁计划',
      type: 'textarea',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4b'],
    }),
  ]),
  sub('T03', 'C', '系统网络-供应链组件漏洞', '供应链组件漏洞', '组件影响面盘点 → 替换/补丁 → 依赖树复扫', '供应链：SBOM/组件版本与替换验证', [
    field({ key: 'component_name', label: '涉事组件/依赖名称', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'sbom_checked',
      label: '是否已完成受影响资产/SBOM 排查',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),
  sub('T03', 'D', '系统网络-账号失陷', '账号失陷', '凭证作废与会话失效 → 横向排查 → 加固认证', '账号失陷：凭证与会话优先作废', [
    field({ key: 'compromised_account', label: '失陷账号', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'credential_rotated',
      label: '凭证/会话是否已作废轮换',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),

  // —— T04 内容社会（4）——
  sub('T04', 'A', '内容社会-有害生成内容扩散', '有害生成内容扩散', '紧急限流下架 → 技术鉴别 → 口径协同闭环', '扩散类：限流/下架与传播量级必填', [
    field({
      key: 'spread_volume',
      label: '扩散量级估计',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N4b', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
    field({ key: 'takedown_proof', label: '下架/限流证明摘要', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T04', 'B', '内容社会-深度伪造谣言', '深度伪造谣言', '紧急限流 → 鉴别溯源 → 辟谣口径发布', '深伪谣言：鉴别结论与辟谣口径', [
    field({
      key: 'deepfake_type',
      label: '伪造形态',
      type: 'select',
      options: ['换脸视频', '语音克隆', '图文伪造', '多模态合成', '其他'],
      seq: 301,
      requiredNodes: ['N4a'],
      group: 'risk',
    }),
    field({
      key: 'debunk_message',
      label: '辟谣/对外口径要点',
      type: 'textarea',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4c'],
    }),
  ]),
  sub('T04', 'C', '内容社会-群体性舆情', '群体性舆情', '舆情监测升级 → 限流协同 → 口径与稳控闭环', '群体舆情：监测升级与口径协同', [
    field({
      key: 'sentiment_level',
      label: '舆情烈度',
      type: 'select',
      options: ['关注', '较大', '重大', '特别重大'],
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
    field({ key: 'comms_plan', label: '口径与稳控措施', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T04', 'D', '内容社会-平台合规下架协同', '平台合规下架协同', '合规要件核对 → 平台协同下架 → 口径与台账闭环', '合规协同：偏审批与平台工单联动', [
    field({
      key: 'compliance_basis',
      label: '合规依据/通知文号',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
    field({ key: 'platform_ticket_no', label: '平台协同工单号', type: 'text', seq: 302, requiredNodes: ['N4a'] }),
  ]),

  // —— T06 无人系统（5）——
  sub('T06', 'A', '无人系统-导航欺骗', '导航欺骗', '禁飞/召回 → 链路与导航核查 → 固件完整性 → 复飞前检查', '导航欺骗：断链/禁飞与导航源核查优先', [
    field({ key: 'nav_anomaly', label: '导航异常现象', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'link_cut_done',
      label: '是否已断链/禁飞指令到位',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N3', 'N4a', 'N4b', 'N5'],
      requiredNodes: ['N3'],
    }),
  ]),
  sub('T06', 'B', '无人系统-链路劫持', '链路劫持', '断链迫降 → 链路鉴权加固 → 固件与密钥轮换', '链路劫持：断链与鉴权密钥轮换', [
    field({ key: 'link_hijack_evidence', label: '链路劫持证据摘要', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'link_auth_rotated',
      label: '链路密钥/鉴权是否已轮换',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4b'],
    }),
  ]),
  sub('T06', 'C', '无人系统-飞控固件异常', '飞控/固件异常', '禁飞 → 固件完整性校验 → 回滚/刷写与复飞检查', '飞控固件：完整性校验与回滚', [
    field({ key: 'firmware_version', label: '飞控/固件版本', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'firmware_integrity_ok',
      label: '固件完整性校验是否通过',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4c', 'N5'],
      requiredNodes: ['N4c'],
      group: 'retest',
    }),
  ]),
  sub('T06', 'D', '无人系统-空域冲突禁飞', '空域冲突/禁飞违规', '立即禁飞/召回 → 空域合规核查 → 复飞审批', '空域冲突：禁飞指令与合规核查', [
    field({ key: 'airspace_zone', label: '涉事空域/禁飞区', type: 'text', seq: 301, requiredNodes: ['N2'], group: 'risk', visibleNodes: ['N2', 'N4a', 'N5'] }),
    field({
      key: 'nofly_order_done',
      label: '禁飞/召回指令是否已下达',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
  ]),
  sub('T06', 'E', '无人系统-动力险情', '电池/动力险情', '迫降/安全着陆优先 → 动力系统排查 → 复飞前检查', '动力险情：迫降安全优先于取证', [
    field({
      key: 'forced_landing_done',
      label: '是否已执行迫降/安全着陆',
      type: 'bool',
      seq: 301,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
    field({ key: 'power_fault_detail', label: '动力/电池故障说明', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),

  // —— T07 工控关基（5）——
  sub('T07', 'A', '工控关基-产线停摆', '产线停摆', '隔离优先 → OT 研判 → 厂商协同恢复 → 恢复验证', '产线停摆：隔离与恢复窗口协同', [
    field({
      key: 'line_impact',
      label: '受影响产线/产能量级',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N3', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
    field({
      key: 'recovery_window',
      label: '计划恢复窗口',
      type: 'text',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4b'],
    }),
  ]),
  sub('T07', 'B', '工控关基-远程入侵OT', '远程入侵 OT', 'IT/OT 隔离 → 入侵溯源 → 厂商协同加固恢复', '远程入侵 OT：隔离与远控通道封堵', [
    field({ key: 'ot_entry_point', label: '疑似入侵入口', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'remote_ot_cut',
      label: '远程运维通道是否已切断',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
  ]),
  sub('T07', 'C', '工控关基-工程机失陷', '工程机失陷', '工程机隔离 → 恶意与配置审计 → 镜像重建与准入', '工程机：主机隔离与黄金镜像恢复', [
    field({ key: 'eng_host_id', label: '工程机标识', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'eng_host_isolated',
      label: '工程机是否已隔离下线',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
  ]),
  sub('T07', 'D', '工控关基-安全仪表误动作', '安全仪表误动作', '联锁安全确认 → 仪表回路审计 → 禁止带病复产', '安全仪表：联锁与回路验证优先', [
    field({ key: 'sis_loop_id', label: '涉事安全仪表/回路', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'interlock_verified',
      label: '安全联锁是否已验证正常',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4c', 'N5'],
      requiredNodes: ['N4c'],
      group: 'retest',
    }),
  ]),
  sub(
    'T07',
    'E',
    '工控关基-一级重大上报',
    '一级重大须上报',
    '隔离 → 强制上报监管/上级 → OT 处置与恢复验证',
    '一级事件：上报节点为硬门禁',
    [
      field({
        key: 'major_report_done',
        label: '一级重大是否已完成上报',
        type: 'bool',
        seq: 301,
        visibleNodes: ['N2', 'N3', 'N4a', 'N5'],
        requiredNodes: ['N3'],
        group: 'retest',
        hint: '硬卡点：未上报不得进入深度恢复',
      }),
      field({
        key: 'report_ref',
        label: '上报文号/回执',
        type: 'text',
        seq: 302,
        visibleNodes: ['N3', 'N4a', 'N5', 'N6'],
        requiredNodes: ['N3'],
        group: 'retest',
      }),
    ],
    (nodes) =>
      nodes.map((n) =>
        n.code === 'N3'
          ? {
              ...n,
              name: '隔离确认与一级上报',
              actions: `${n.actions}；一级重大须完成监管/上级上报`,
              isGate: true,
              gateField: n.gateField ? `${n.gateField},major_report_done` : 'major_report_done',
              gateMode: 'true' as const,
              gateHint: '一级重大：隔离与上报均须完成',
            }
          : n,
      ),
  ),

  // —— T08 车联网（5）——
  sub('T08', 'A', '车联网-远程控制风险', '远程控制风险', '远控紧急策略 → 账号与链路加固 → 存量车端验证', '远控风险：紧急策略与远控通道收束', [
    field({ key: 'remote_policy', label: '已执行的远控紧急策略', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'remote_channel_closed',
      label: '高风险远控通道是否已关闭',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),
  sub('T08', 'B', '车联网-车云平台入侵', '车云平台入侵', '云侧止血 → 租户隔离 → 车云链路加固与复测', '车云入侵：云侧封禁与租户隔离', [
    field({ key: 'cloud_tenant', label: '涉事云租户/环境', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'identity' }),
    field({
      key: 'cloud_contain_done',
      label: '云侧止血/隔离是否完成',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),
  sub('T08', 'C', '车联网-OTA投毒失败', 'OTA 投毒/失败', '暂停 OTA → 包完整性核查 → 回滚/重签与存量推送', 'OTA 路径：暂停推送与包签名核查', [
    field({
      key: 'ota_package_id',
      label: 'OTA 包标识/版本',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'identity',
    }),
    field({ key: 'ota_paused', label: '是否已暂停 OTA 推送', type: 'bool', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T08', 'D', '车联网-车端漏洞存量', '车端漏洞存量', '影响车型盘点 → 补丁/OTA 计划 → 存量闭环', '存量漏洞：车型覆盖与推送进度', [
    field({ key: 'affected_models', label: '影响车型清单', type: 'textarea', seq: 301, requiredNodes: ['N4a'], group: 'risk' }),
    field({
      key: 'patch_coverage',
      label: '补丁/OTA 覆盖率',
      type: 'text',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4c'],
      group: 'retest',
    }),
  ]),
  sub('T08', 'E', '车联网-车队规模事件', '车队规模事件', '车队级远控策略 → 批量隔离 → 分批恢复验证', '车队级：批量策略与分批恢复', [
    field({
      key: 'fleet_size',
      label: '涉事车辆规模',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
    field({ key: 'fleet_policy', label: '车队级紧急策略说明', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),

  // —— T09 智能硬件（4）——
  sub('T09', 'A', '智能硬件-僵尸网络', '僵尸网络', '批量隔离与身份作废 → C2 溯源 → 固件修复与存量清零', '僵尸网络：批量隔离与 C2 处置', [
    field({
      key: 'botnet_scale',
      label: '受控设备规模估计',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
    field({ key: 'c2_action', label: 'C2 处置与设备身份作废说明', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T09', 'B', '智能硬件-固件后门', '固件后门', '停推/召回 → 固件审计刷写 → 签名链加固', '固件后门：停推与刷写验证', [
    field({ key: 'backdoor_indicator', label: '后门特征/检出说明', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'firmware_reflash_done',
      label: '干净固件是否已刷写验证',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4b', 'N4c', 'N5'],
      requiredNodes: ['N4c'],
      group: 'retest',
    }),
  ]),
  sub('T09', 'C', '智能硬件-批量设备失陷', '批量设备失陷', '批量隔离 → 身份吊销 → 固件修复与库存排查', '批量失陷：库存与在网设备清册', [
    field({
      key: 'batch_asset_count',
      label: '失陷/受影响设备数量',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
    field({ key: 'inventory_sweep', label: '库存与在网排查结论', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T09', 'D', '智能硬件-现场事件', '家用/商用现场事件', '现场隔离 → 单设备取证修复 → 同类型号排查', '现场事件：单点隔离优先，再扩同类排查', [
    field({
      key: 'site_device_id',
      label: '现场设备序列号/资产号',
      type: 'text',
      seq: 301,
      visibleNodes: ['N1', 'N2', 'N4a', 'N5'],
      requiredNodes: ['N1'],
      group: 'identity',
    }),
    field({
      key: 'onsite_isolation_done',
      label: '现场隔离是否完成',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
  ]),

  // —— T10 伦理合规（4）——
  sub('T10', 'A', '伦理合规-算法未备案违规上线', '算法未备案/违规上线', '下线或限流 → 备案差距分析 → 法务会签与整改', '未备案上线：先停用再补备案材料', [
    field({
      key: 'algo_name',
      label: '算法/服务名称',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'identity',
    }),
    field({ key: 'service_suspended', label: '是否已下线或限流', type: 'bool', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T10', 'B', '伦理合规-歧视偏见投诉', '歧视偏见投诉', '投诉受理与影响评估 → 模型/策略纠偏 → 会签闭环', '偏见投诉：影响评估与纠偏措施', [
    field({ key: 'complaint_summary', label: '投诉要点', type: 'textarea', seq: 301, requiredNodes: ['N2'], visibleNodes: ['N2', 'N4a', 'N5'], group: 'risk' }),
    field({ key: 'bias_mitigation', label: '纠偏/公平性措施', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T10', 'C', '伦理合规-深度合成标识缺失', '深度合成标识缺失', '标识补打/下架 → 合成内容排查 → 合规台账', '标识缺失：补标识或下架', [
    field({ key: 'content_scope', label: '未标识内容范围', type: 'textarea', seq: 301, requiredNodes: ['N4a'] }),
    field({
      key: 'labeling_fixed',
      label: '是否已补标识或下架',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N4a', 'N4b', 'N5'],
      requiredNodes: ['N4a'],
    }),
  ]),
  sub('T10', 'D', '伦理合规-监管约谈', '监管约谈', '约谈要点对齐 → 整改承诺与会签 → 落实跟踪', '监管约谈：会签与整改台账为主', [
    field({
      key: 'interview_ref',
      label: '约谈通知/会议纪要编号',
      type: 'text',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'identity',
    }),
    field({ key: 'rectify_commitment', label: '整改承诺要点', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),

  // —— T11 前沿失控（4）——
  sub('T11', 'A', '前沿失控-工具滥用越权调用', '工具滥用/越权调用', '切断工具权限 → 行为审计 → 策略回收与受控再启用', '一律先切断工具/插件权限再审计', [
    field({
      key: 'tool_permission_cut',
      label: '工具/插件权限是否已切断',
      type: 'bool',
      seq: 301,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
    field({ key: 'abuse_audit_summary', label: '越权调用审计摘要', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T11', 'B', '前沿失控-自主循环失控', '自主循环失控', '紧急中断循环 → 目标/预算熔断 → 受控再启用', '自主循环：熔断与步数/预算限制', [
    field({
      key: 'loop_halted',
      label: '自主循环是否已中断',
      type: 'bool',
      seq: 301,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
    field({ key: 'loop_budget_fix', label: '熔断/预算限制措施', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T11', 'C', '前沿失控-环境逃逸', '环境逃逸', '隔离运行环境 → 逃逸路径封堵 → 受控再启用', '环境逃逸：运行环境隔离与边界加固', [
    field({
      key: 'runtime_isolated',
      label: '运行环境是否已隔离',
      type: 'bool',
      seq: 301,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
    field({ key: 'escape_path', label: '逃逸路径与封堵措施', type: 'textarea', seq: 302, requiredNodes: ['N4a'] }),
  ]),
  sub('T11', 'D', '前沿失控-高风险能力误开', '高风险能力误开', '关闭高风险能力 → 能力开关审计 → 受控再启用审批', '高风险能力：立即关闭并审计开关', [
    field({ key: 'risky_capability', label: '误开的高风险能力', type: 'text', seq: 301, requiredNodes: ['N4a'], group: 'risk' }),
    field({
      key: 'capability_disabled',
      label: '高风险能力是否已关闭',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N3', 'N4a', 'N5'],
      requiredNodes: ['N3'],
    }),
  ]),

  // —— T12 其他新型（2）——
  sub('T12', 'A', '其他新型-挂靠分型', '挂靠分型', '快速登记 → 强制挂靠至 T01–T11 → 转入对应流程', '研判后必须选择挂靠类型', [
    field({
      key: 'attach_reason',
      label: '挂靠理由',
      type: 'textarea',
      seq: 301,
      visibleNodes: ['N2', 'N3', 'N5'],
      requiredNodes: ['N2'],
      group: 'risk',
    }),
  ]),
  sub('T12', 'B', '其他新型-实验模板', '实验模板', '登记实验检查项 → 受控处置 → 评估是否升格正式类型', '实验模板：定制检查项与升格建议', [
    field({
      key: 'experiment_checklist',
      label: '实验模板定制检查项',
      type: 'textarea',
      seq: 301,
      visibleNodes: ['N2', 'N4a', 'N5'],
      requiredNodes: ['N2'],
      group: 'action',
    }),
    field({
      key: 'promote_formal_type',
      label: '是否建议升格为正式类型',
      type: 'bool',
      seq: 302,
      visibleNodes: ['N6', 'N7'],
      requiredNodes: ['N6'],
      group: 'retest',
    }),
  ]),
]

/** 兼容旧名 */
export const PHASE1_SUBTYPE_META = TX_SUBTYPE_META

export function isPhase1SubtypeCode(code: string): boolean {
  return TX_SUBTYPE_META.some((m) => m.code === code)
}

export function getPhase1SubtypeMeta(code: string): TxSubtypeMeta | undefined {
  return TX_SUBTYPE_META.find((m) => m.code === code)
}

export const PHASE1_SUBTYPE_CODES = TX_SUBTYPE_META.map((m) => m.code)
export const TX_SUBTYPE_CODES = PHASE1_SUBTYPE_CODES

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function mergeFields(base: FormFieldDef[], extra: FormFieldDef[]): FormFieldDef[] {
  const map = new Map<string, FormFieldDef>()
  for (const f of base) map.set(f.key, f)
  for (const f of extra) map.set(f.key, { ...map.get(f.key), ...f })
  return [...map.values()].sort((a, b) => a.seq - b.seq)
}

export function buildPhase1SubtypeDefinitions(parents: FlowDefinition[]): FlowDefinition[] {
  return TX_SUBTYPE_META.map((meta) => {
    const parent = parents.find((p) => p.eventType.code === meta.parentCode)
    if (!parent) {
      throw new Error(`缺少父类流程定义 ${meta.parentCode}，无法生成 ${meta.code}`)
    }

    const cloned = cloneDeep(parent)
    let nodes = cloned.flow.nodes.map((n) => ({
      ...n,
      nextCodes: [...n.nextCodes],
      backCodes: [...n.backCodes],
    }))
    if (meta.patchNodes) nodes = meta.patchNodes(nodes)

    nodes = nodes.map((n) => {
      if (n.code === 'N2' || n.code.startsWith('N4')) {
        return { ...n, actions: `${n.actions}（小类：${meta.short}；${meta.disposeHint}）` }
      }
      return n
    })

    const parentSeq = cloned.eventType.seq
    const letterRank = meta.letter.charCodeAt(0) - 'A'.charCodeAt(0) + 1

    return {
      eventType: {
        ...cloned.eventType,
        id: meta.code,
        code: meta.code,
        name: meta.name,
        seq: 100 + parentSeq * 10 + letterRank,
        coreCapability: `${cloned.eventType.coreCapability} · ${meta.short}`,
      },
      flow: {
        code: `FLOW-${meta.code.replace('-', '')}`,
        name: `${meta.name}应急流程`,
        professionalGoal: meta.goal,
        nodes,
      },
      fields: mergeFields(cloned.fields, meta.extraFields),
    } satisfies FlowDefinition
  })
}

/** 十二类总类代码（T01…T12），仅态势/管理用，不参与建单 */
export function isMajorEventTypeCode(code: string): boolean {
  return /^T\d{2}$/.test(code)
}

/** 建单可选：只要小类（Txx-A…），排除总类 */
export function filterEventTypesForCreate<T extends { code: string }>(types: T[]): T[] {
  return sortEventTypesForCreate(types.filter((t) => !isMajorEventTypeCode(t.code)))
}

/** 建单下拉：按大类分组，小类码序排列 */
export function sortEventTypesForCreate<T extends { code: string }>(types: T[]): T[] {
  const majorOf = (code: string) => {
    const m = /^(T\d{2})/.exec(code)
    return m?.[1] ?? code
  }
  return [...types].sort((a, b) => {
    const ma = majorOf(a.code)
    const mb = majorOf(b.code)
    if (ma !== mb) return ma.localeCompare(mb, 'en')
    return a.code.localeCompare(b.code, 'en')
  })
}
