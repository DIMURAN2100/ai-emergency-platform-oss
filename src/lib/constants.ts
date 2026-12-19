/** 主题五维分析轴（主轴，产品规划 §4.1） */
export const DIMENSIONS = [
  { key: 'risk_mgmt', label: '风险管理' },
  { key: 'model_dev', label: '模型研发' },
  { key: 'sys_deploy', label: '系统部署' },
  { key: 'app_runtime', label: '应用运行' },
  { key: 'industry', label: '产业生态' },
] as const

export type DimensionKey = (typeof DIMENSIONS)[number]['key']

export const DIMENSION_LABELS: Record<string, string> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.key, d.label]),
)

/** 环境四维（副轴，整体需求 P-S-14） */
export const ENV_DIMENSIONS = [
  { key: 'tech_dev', label: '技术发展' },
  { key: 'market_demand', label: '市场需求' },
  { key: 'policy_env', label: '政策环境' },
  { key: 'culture_diff', label: '文化差异' },
] as const

export type EnvDimensionKey = (typeof ENV_DIMENSIONS)[number]['key']

export const ENV_DIMENSION_LABELS: Record<string, string> = Object.fromEntries(
  ENV_DIMENSIONS.map((d) => [d.key, d.label]),
)

/** 十二类安全问题（与应急事件类型 T01–T12 / 情报 domainHint 对齐） */
export const DOMAIN_HINTS = [
  { key: 'T01', label: '模型算法' },
  { key: 'T02', label: '数据隐私' },
  { key: 'T03', label: '系统网络' },
  { key: 'T04', label: '内容社会' },
  { key: 'T05', label: '机器人' },
  { key: 'T06', label: '无人系统' },
  { key: 'T07', label: '工控关基' },
  { key: 'T08', label: '车联网' },
  { key: 'T09', label: '智能硬件' },
  { key: 'T10', label: '伦理合规' },
  { key: 'T11', label: '前沿失控' },
  { key: 'T12', label: '其他' },
] as const

export type DomainHintKey = (typeof DOMAIN_HINTS)[number]['key']

export const DOMAIN_HINT_LABELS: Record<string, string> = Object.fromEntries(
  DOMAIN_HINTS.map((d) => [d.key, d.label]),
)

/** 事件性质（情报形态，与大屏研判流一致） */
export const EVENT_NATURES = [
  { key: 'incident', label: '安全事件' },
  { key: 'vulnerability', label: '漏洞' },
  { key: 'policy', label: '政策标准' },
  { key: 'industry', label: '产业动态' },
  { key: 'research', label: '研究动态' },
] as const

export type EventNatureKey = (typeof EVENT_NATURES)[number]['key']

export const EVENT_NATURE_LABELS: Record<string, string> = Object.fromEntries(
  EVENT_NATURES.map((d) => [d.key, d.label]),
)

/** 文化差异子标签（env 含 culture_diff 时建议填写） */
export const CULTURE_FACETS = [
  { key: 'regulatory_stance', label: '监管取向' },
  { key: 'public_acceptance', label: '公众接受度' },
  { key: 'ethical_debate', label: '伦理争议' },
  { key: 'media_framing', label: '报道框架' },
] as const

export type CultureFacetKey = (typeof CULTURE_FACETS)[number]['key']

export const CULTURE_FACET_LABELS: Record<string, string> = Object.fromEntries(
  CULTURE_FACETS.map((d) => [d.key, d.label]),
)

export const SCOPES = [
  { key: 'global', label: '全球' },
  { key: 'domestic', label: '全国' },
  { key: 'local', label: '全市' },
] as const

export const SCOPE_LABELS: Record<string, string> = Object.fromEntries(
  SCOPES.map((s) => [s.key, s.label]),
)

export const DATA_CHANNEL_LABELS: Record<string, string> = {
  public_crawl: '公网采集',
  opinion_api: '舆情对接',
  vendor_feed: '数据订阅',
  manual: '人工补录',
}

export const INTEL_STATUS_LABELS: Record<string, string> = {
  raw: '原始',
  tagged: '已打标',
  review: '待复核',
  warned: '已预警',
  converted: '已转工单',
  ignored: '已忽略',
}

/** 响应级别与 SLA（定位与能力 §4.3） */
export const LEVELS = [
  { level: 1, label: '一级（特别重大）', hours: 1 },
  { level: 2, label: '二级（重大）', hours: 2 },
  { level: 3, label: '三级（较大）', hours: 8 },
  { level: 4, label: '四级（一般）', hours: 24 },
] as const

export const LEVEL_LABELS: Record<number, string> = {
  1: '一级',
  2: '二级',
  3: '三级',
  4: '四级',
}

export const LEVEL_RESPONSE_HOURS: Record<number, number> = {
  1: 1,
  2: 2,
  3: 8,
  4: 24,
}

export const REPORT_CHANNELS = [
  { key: 'phone', label: '电话热线' },
  { key: 'self', label: '平台自报' },
  { key: 'intel', label: '态势转单' },
  { key: 'detection', label: '检测中心通报' },
  { key: 'other', label: '其他' },
] as const

export const REPORT_CHANNEL_LABELS: Record<string, string> = Object.fromEntries(
  REPORT_CHANNELS.map((c) => [c.key, c.label]),
)

/** 工单状态机（§5.9） */
export const TICKET_STATUSES = [
  'pending_accept',
  'assessing',
  'handling',
  'awaiting_confirm',
  'returned',
  'reviewing',
  'awaiting_followup',
  'closed',
  'voided',
] as const

export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const TICKET_STATUS_LABELS: Record<string, string> = {
  pending_accept: '待受理',
  assessing: '研判中',
  handling: '处置中',
  awaiting_confirm: '待确认',
  returned: '已退回',
  reviewing: '复盘中',
  awaiting_followup: '待回访',
  closed: '已关闭',
  voided: '已作废',
}

export const OPEN_STATUSES: string[] = [
  'pending_accept',
  'assessing',
  'handling',
  'awaiting_confirm',
  'returned',
  'reviewing',
  'awaiting_followup',
]

export const WARNING_COLORS = [
  { key: 'blue', label: '蓝色预警' },
  { key: 'yellow', label: '黄色预警' },
  { key: 'orange', label: '橙色预警' },
  { key: 'red', label: '红色预警' },
] as const

export const WARNING_COLOR_LABELS: Record<string, string> = Object.fromEntries(
  WARNING_COLORS.map((c) => [c.key, c.label]),
)

/** 安全相关度阈值：低于该分数不上大屏，进入待复核 */
export const RISK_SCORE_THRESHOLD = 45
