/**
 * 情报粗打标：五维归类、标签抽取、安全相关度评分。
 * 采集端与人工补录共用，保证入库口径一致。
 */

interface RuleSet {
  dimension: string
  /** 命中任一关键词即归入该维度 */
  keywords: string[]
  weight: number
}

const DIMENSION_RULES: RuleSet[] = [
  {
    dimension: 'model_dev',
    weight: 3,
    keywords: [
      'prompt injection',
      'jailbreak',
      'data poisoning',
      'model extraction',
      'alignment',
      'fine-tun',
      'hallucinat',
      'adversarial',
      'red team',
      '提示注入',
      '越狱',
      '数据投毒',
      '模型窃取',
      '对齐',
      '微调',
      '幻觉',
      '对抗样本',
      '训练数据',
    ],
  },
  {
    dimension: 'sys_deploy',
    weight: 3,
    keywords: [
      'supply chain',
      'firmware',
      'rce',
      'remote code execution',
      'cve-',
      'cnvd',
      'vulnerab',
      'misconfig',
      'exposed',
      'unencrypted',
      'auth bypass',
      'container',
      'kubernetes',
      '供应链',
      '固件',
      '远程代码执行',
      '漏洞',
      '配置不当',
      '暴露面',
      '未加密',
      '鉴权绕过',
      '越权',
      '推理服务',
    ],
  },
  {
    dimension: 'app_runtime',
    weight: 3,
    keywords: [
      'deepfake',
      'botnet',
      'ransomware',
      'fraud',
      'robot',
      'drone',
      'uav',
      'vehicle',
      'ota',
      'plc',
      'scada',
      'ics',
      'agent',
      'spoofing',
      'collision',
      'e-stop',
      '深度伪造',
      '深伪',
      '僵尸网络',
      '勒索',
      '诈骗',
      '机器人',
      '无人机',
      '车联网',
      '工控',
      '产线',
      '智能体',
      '欺骗干扰',
      '碰撞',
      '急停',
      '失控',
    ],
  },
  {
    dimension: 'risk_mgmt',
    weight: 2,
    keywords: [
      'ai act',
      'regulat',
      'compliance',
      'governance',
      'audit',
      'standard',
      'evaluation protocol',
      'guideline',
      '监管',
      '合规',
      '治理',
      '备案',
      '审查',
      '标准',
      '评测',
      '指引',
      '法规',
      '演练',
      '应急',
    ],
  },
  {
    dimension: 'industry',
    weight: 1,
    keywords: [
      'funding',
      'investment',
      'market',
      'acquisition',
      'ipo',
      'partnership',
      '融资',
      '投融资',
      '市场',
      '并购',
      '产业',
      '生态',
      '产值',
    ],
  },
]

/** 安全相关度加分词：命中越多越可能是真正的安全事件 */
const SECURITY_SIGNALS: Array<[string[], number]> = [
  [['zero-day', '0day', '在野利用', 'exploited in the wild', 'actively exploited'], 22],
  [['rce', 'remote code execution', '远程代码执行', '任意代码执行'], 18],
  [['data breach', 'leak', '泄露', '外泄', 'exfiltrat'], 16],
  [['injury', '伤人', '事故', 'casualt', 'collision', '碰撞'], 20],
  [['ransomware', '勒索', '停机', 'production halt'], 18],
  [['bypass', '绕过', 'auth bypass', '越权', 'privilege escalation'], 14],
  [['vulnerab', '漏洞', 'cve-', 'cnvd', 'cavd'], 14],
  [['botnet', '僵尸网络', 'malware', '恶意'], 12],
  [['deepfake', '深伪', '深度伪造', 'fraud', '诈骗'], 12],
  [['out of control', '失控', 'refuses shutdown', '拒绝关闭', '越权调用'], 18],
  [['patch', '补丁', 'advisory', '公告', 'mitigation', '缓解'], 6],
  [['regulat', '监管', 'compliance', '合规', '罚款', 'fine'], 6],
]

/** AI / 机器人主题词：不含这些则大概率与本平台无关 */
const AI_TOPIC_WORDS = [
  'ai',
  'artificial intelligence',
  'machine learning',
  'llm',
  'model',
  'agent',
  'robot',
  'drone',
  'uav',
  'autonomous',
  'algorithm',
  'neural',
  'genai',
  '人工智能',
  '大模型',
  '模型',
  '智能体',
  '机器人',
  '无人机',
  '无人系统',
  '自动驾驶',
  '算法',
  '具身智能',
  '生成式',
]

const TAG_DICTIONARY: Array<[string[], string]> = [
  [['prompt injection', '提示注入'], '提示注入'],
  [['jailbreak', '越狱'], '越狱'],
  [['data poisoning', '数据投毒'], '数据投毒'],
  [['model extraction', '模型窃取'], '模型窃取'],
  [['deepfake', '深伪', '深度伪造'], '深度伪造'],
  [['supply chain', '供应链'], '供应链'],
  [['firmware', '固件'], '固件'],
  [['ransomware', '勒索'], '勒索软件'],
  [['botnet', '僵尸网络'], '僵尸网络'],
  [['robot', '机器人', '机械臂', 'amr'], '机器人安全'],
  [['drone', 'uav', '无人机'], '无人机安全'],
  [['vehicle', 'ota', '车联网', '座舱'], '车联网'],
  [['plc', 'scada', 'ics', '工控', '产线'], '工业控制'],
  [['iot', '物联网', 'camera', '摄像头', '门锁'], '物联网'],
  [['agent', '智能体'], '智能体安全'],
  [['privacy', '隐私', '个人信息'], '个人信息'],
  [['leak', '泄露', '外泄'], '数据泄露'],
  [['regulat', '监管', 'ai act', '法案'], '监管合规'],
  [['audit', '审计', '备案', '评估'], '安全评估'],
  [['bypass', '绕过', '越权'], '鉴权绕过'],
  [['spoofing', '欺骗', '干扰'], '导航/信号欺骗'],
  [['e-stop', '急停', 'emergency stop'], '急停失效'],
  [['funding', '融资', '投融资'], '产业生态'],
]

export interface TaggingResult {
  dimension: string
  envDimension: string[]
  cultureFacet: string[]
  tags: string[]
  riskScore: number
  vulnId: string | null
  isSecurityRelated: boolean
}

const ENV_RULES: Array<{ key: string; keywords: string[] }> = [
  {
    key: 'tech_dev',
    keywords: [
      'breakthrough',
      'research',
      'architecture',
      'inference',
      'gpu',
      'chip',
      'open source',
      'benchmark',
      'frontier model',
      '技术突破',
      '架构',
      '推理',
      '算力',
      '开源',
      '基准测试',
      '前沿模型',
      '固件',
      '算法',
    ],
  },
  {
    key: 'market_demand',
    keywords: [
      'funding',
      'investment',
      'market',
      'acquisition',
      'ipo',
      'partnership',
      'deployment',
      'adoption',
      'commercial',
      '融资',
      '投融资',
      '市场',
      '并购',
      '部署规模',
      '商业化',
      '订单',
      '产值',
    ],
  },
  {
    key: 'policy_env',
    keywords: [
      'ai act',
      'regulation',
      'regulatory',
      'compliance',
      'law',
      'bill',
      'guideline',
      'standard',
      'mandate',
      '备案',
      '监管',
      '合规',
      '法案',
      '条例',
      '指引',
      '标准',
      '立法',
      '罚款',
    ],
  },
  {
    key: 'culture_diff',
    keywords: [
      'public opinion',
      'backlash',
      'trust',
      'ethical',
      'bias',
      'discrimination',
      'narrative',
      'framing',
      'acceptance',
      '舆论',
      '公众',
      '伦理',
      '歧视',
      '偏见',
      '叙事',
      '接受度',
      '抵制',
      '争议',
    ],
  },
]

const CULTURE_RULES: Array<{ key: string; keywords: string[] }> = [
  {
    key: 'regulatory_stance',
    keywords: ['regulat', 'enforcement', 'ban', 'permit', 'mandate', '监管', '执法', '禁止', '许可', '强监管'],
  },
  {
    key: 'public_acceptance',
    keywords: ['public', 'trust', 'backlash', 'protest', 'acceptance', '公众', '信任', '抵制', '接受度'],
  },
  {
    key: 'ethical_debate',
    keywords: ['ethical', 'bias', 'discrimination', 'job loss', 'weapon', '伦理', '歧视', '就业', '武器化'],
  },
  {
    key: 'media_framing',
    keywords: ['narrative', 'framing', 'headline', 'sensational', '报道', '叙事', '标题', '框架'],
  },
]

function tagEnvAndCulture(haystack: string): { envDimension: string[]; cultureFacet: string[] } {
  const envDimension: string[] = []
  for (const rule of ENV_RULES) {
    if (rule.keywords.some((word) => haystack.includes(word))) envDimension.push(rule.key)
  }
  if (envDimension.length === 0) envDimension.push('tech_dev')

  const cultureFacet: string[] = []
  if (envDimension.includes('culture_diff')) {
    for (const rule of CULTURE_RULES) {
      if (rule.keywords.some((word) => haystack.includes(word))) cultureFacet.push(rule.key)
    }
  }
  if (envDimension.includes('policy_env') && !envDimension.includes('culture_diff')) {
    if (CULTURE_RULES[0].keywords.some((word) => haystack.includes(word))) {
      cultureFacet.push('regulatory_stance')
    }
  }

  return { envDimension: envDimension.slice(0, 3), cultureFacet: cultureFacet.slice(0, 4) }
}

const VULN_PATTERNS = [
  /CVE-\d{4}-\d{4,7}/i,
  /CNVD-\d{4}-\d{3,6}/i,
  /CNNVD-\d{6}-\d{3,6}/i,
  /CAVD-\d{4}-\d{3,6}/i,
]

export function tagIntel(input: { title: string; summary?: string | null; content?: string | null }): TaggingResult {
  const haystack = `${input.title} ${input.summary ?? ''} ${input.content ?? ''}`.toLowerCase()

  // 维度：按权重取命中最强的一类
  let dimension = 'risk_mgmt'
  let bestScore = -1
  for (const rule of DIMENSION_RULES) {
    const hits = rule.keywords.filter((word) => haystack.includes(word)).length
    if (hits === 0) continue
    const score = hits * rule.weight
    if (score > bestScore) {
      bestScore = score
      dimension = rule.dimension
    }
  }

  // 标签
  const tags: string[] = []
  for (const [words, tag] of TAG_DICTIONARY) {
    if (tags.includes(tag)) continue
    if (words.some((word) => haystack.includes(word))) tags.push(tag)
  }

  // 安全相关度
  const aiRelated = AI_TOPIC_WORDS.some((word) => haystack.includes(word))
  let riskScore = aiRelated ? 34 : 8
  for (const [words, bonus] of SECURITY_SIGNALS) {
    if (words.some((word) => haystack.includes(word))) riskScore += bonus
  }
  if (!aiRelated) riskScore = Math.min(riskScore, 30)
  riskScore = Math.max(0, Math.min(100, riskScore))

  const { envDimension, cultureFacet } = tagEnvAndCulture(haystack)

  // 漏洞编号
  let vulnId: string | null = null
  const rawText = `${input.title} ${input.summary ?? ''} ${input.content ?? ''}`
  for (const pattern of VULN_PATTERNS) {
    const match = pattern.exec(rawText)
    if (match) {
      vulnId = match[0].toUpperCase()
      break
    }
  }

  return {
    dimension,
    envDimension,
    cultureFacet,
    tags: tags.slice(0, 8),
    riskScore,
    vulnId,
    isSecurityRelated: aiRelated && riskScore >= 40,
  }
}

/** 依据来源域名/语言推断范围 */
export function inferScope(sourceUrl: string, language: string): 'global' | 'domestic' | 'local' {
  const lower = sourceUrl.toLowerCase()
  if (lower.includes('sz.gov.cn') || lower.includes('longgang') || lower.includes('szwx.gov.cn')) {
    return 'local'
  }
  if (lower.includes('.cn') || language === 'zh') return 'domestic'
  return 'global'
}

/** URL 归一化：去掉跟踪参数与末尾斜杠，提升幂等命中率 */
export function normalizeUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl)
    const dropPrefixes = ['utm_', 'from', 'ref', 'spm']
    for (const key of [...url.searchParams.keys()]) {
      if (dropPrefixes.some((prefix) => key.toLowerCase().startsWith(prefix))) {
        url.searchParams.delete(key)
      }
    }
    url.hash = ''
    let normalized = url.toString()
    if (normalized.endsWith('/')) normalized = normalized.slice(0, -1)
    return normalized
  } catch {
    return rawUrl.trim()
  }
}
