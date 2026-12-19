export type IntelExportFieldKey =
  | 'id'
  | 'title'
  | 'translatedZh'
  | 'summary'
  | 'content'
  | 'sourceUrl'
  | 'materialLinks'
  | 'sourcePlatform'
  | 'publishTime'
  | 'publishTimeReliable'
  | 'crawlTime'
  | 'language'
  | 'scope'
  | 'geoDomestic'
  | 'country'
  | 'province'
  | 'city'
  | 'district'
  | 'region'
  | 'orgs'
  | 'dimension'
  | 'envDimension'
  | 'cultureFacet'
  | 'tags'
  | 'eventNature'
  | 'domainHint'
  | 'eventClusterId'
  | 'riskScore'
  | 'confidence'
  | 'sourceTier'
  | 'dataChannel'
  | 'status'
  | 'analysisSummary'
  | 'analysisReason'
  | 'impactSummary'
  | 'actionAdvice'
  | 'keyEvidence'
  | 'vulnId'
  | 'vulnIds'
  | 'vulnStatus'
  | 'affectedProducts'
  | 'cvss'
  | 'analyzedBy'
  | 'analysisBatch'

export interface IntelExportFieldDef {
  key: IntelExportFieldKey
  labelZh: string
  defaultOn: boolean
}

/** 表头展示：英文（中文） */
export function exportHeader(def: IntelExportFieldDef): string {
  return `${def.key}（${def.labelZh}）`
}

export const INTEL_EXPORT_FIELDS: IntelExportFieldDef[] = [
  { key: 'id', labelZh: '情报ID', defaultOn: false },
  { key: 'title', labelZh: '原文标题', defaultOn: true },
  { key: 'translatedZh', labelZh: '中文标题', defaultOn: true },
  { key: 'summary', labelZh: '摘要', defaultOn: true },
  { key: 'content', labelZh: '正文(中文)', defaultOn: true },
  { key: 'sourceUrl', labelZh: '材料链接(主)', defaultOn: true },
  { key: 'materialLinks', labelZh: '材料链接列表', defaultOn: true },
  { key: 'sourcePlatform', labelZh: '来源平台', defaultOn: true },
  { key: 'publishTime', labelZh: '发布时间', defaultOn: true },
  { key: 'publishTimeReliable', labelZh: '发布时间是否可靠', defaultOn: false },
  { key: 'crawlTime', labelZh: '采集时间', defaultOn: false },
  { key: 'language', labelZh: '语种', defaultOn: false },
  { key: 'scope', labelZh: '范围', defaultOn: true },
  { key: 'geoDomestic', labelZh: '精准提及地是否国内', defaultOn: false },
  { key: 'country', labelZh: '精准提及地·国家', defaultOn: true },
  { key: 'province', labelZh: '精准提及地·省份', defaultOn: true },
  { key: 'city', labelZh: '精准提及地·地市', defaultOn: true },
  { key: 'district', labelZh: '精准提及地·区县', defaultOn: false },
  { key: 'region', labelZh: '地区(兼容)', defaultOn: false },
  { key: 'orgs', labelZh: '涉及机构', defaultOn: false },
  { key: 'dimension', labelZh: '主题五维', defaultOn: true },
  { key: 'envDimension', labelZh: '环境四维', defaultOn: true },
  { key: 'cultureFacet', labelZh: '文化差异子标签', defaultOn: false },
  { key: 'tags', labelZh: '标签', defaultOn: true },
  { key: 'eventNature', labelZh: '事件性质', defaultOn: false },
  { key: 'domainHint', labelZh: '领域预判', defaultOn: false },
  { key: 'eventClusterId', labelZh: '事件聚类键', defaultOn: false },
  { key: 'riskScore', labelZh: '风险分', defaultOn: true },
  { key: 'confidence', labelZh: '置信度', defaultOn: true },
  { key: 'sourceTier', labelZh: '来源等级', defaultOn: false },
  { key: 'dataChannel', labelZh: '数据通道', defaultOn: false },
  { key: 'status', labelZh: '状态', defaultOn: true },
  { key: 'analysisSummary', labelZh: '研判结论', defaultOn: false },
  { key: 'analysisReason', labelZh: '研判依据', defaultOn: false },
  { key: 'impactSummary', labelZh: '影响分析', defaultOn: false },
  { key: 'actionAdvice', labelZh: '行动建议', defaultOn: false },
  { key: 'keyEvidence', labelZh: '关键证据', defaultOn: false },
  { key: 'vulnId', labelZh: '主漏洞编号', defaultOn: false },
  { key: 'vulnIds', labelZh: '全部漏洞编号', defaultOn: false },
  { key: 'vulnStatus', labelZh: '漏洞利用状态', defaultOn: false },
  { key: 'affectedProducts', labelZh: '受影响产品', defaultOn: false },
  { key: 'cvss', labelZh: 'CVSS分值', defaultOn: false },
  { key: 'analyzedBy', labelZh: '分析主体', defaultOn: false },
  { key: 'analysisBatch', labelZh: '分析批次', defaultOn: false },
]

export const INTEL_EXPORT_MAX = 5000
