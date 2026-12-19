/**
 * 将布尔检索式展开为搜索引擎可执行的自然语言查询串。
 * 支持简化语法：
 *   (a|b)&(c|d|e)  → 主题 × 场景 组合（有上限）
 *   普通文本       → 原样
 */

export interface SearchQueryDef {
  id: string
  label: string
  scopeHint: 'global' | 'domestic' | 'local'
  expression: string
  enabled?: boolean
}

export interface SearchQueryConfig {
  schemaVersion: number
  description?: string
  defaults: {
    perQueryLimit: number
    maxSearchItems: number
    preferScope: 'global' | 'domestic' | 'local'
  }
  queries: SearchQueryDef[]
}

/** 拆出顶层 & 连接的括号组，或整串当作一组 */
function splitAndGroups(expression: string): string[] {
  const text = expression.trim()
  if (!text.includes('&')) return [text]

  const groups: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth -= 1
    else if (ch === '&' && depth === 0) {
      groups.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  groups.push(text.slice(start).trim())
  return groups.filter(Boolean)
}

function unwrapParens(group: string): string {
  const t = group.trim()
  if (t.startsWith('(') && t.endsWith(')')) return t.slice(1, -1).trim()
  return t
}

function splitOrTerms(group: string): string[] {
  return unwrapParens(group)
    .split('|')
    .map((t) => t.trim())
    .filter(Boolean)
}

/**
 * 展开单条表达式为若干搜索串。
 * - 两组：(主题)&(场景) → 每个场景配一个精简主题（优先中文词）
 * - 多于两组：取前两组组合，其余词附加到每条末尾
 * - 无 &：整式拆 OR 后各成一条（最多 maxCombos）
 */
export function expandExpression(expression: string, maxCombos = 8): string[] {
  const groups = splitAndGroups(expression)
  if (groups.length === 1) {
    const terms = splitOrTerms(groups[0])
    if (terms.length <= 1) return [unwrapParens(expression)].filter(Boolean)
    return terms.slice(0, maxCombos)
  }

  const topicTerms = splitOrTerms(groups[0])
  const sceneTerms = splitOrTerms(groups[1])
  const tail = groups
    .slice(2)
    .flatMap(splitOrTerms)
    .slice(0, 2)
    .join(' ')

  // 主题优先选中文，否则取前 2 个
  const zhTopics = topicTerms.filter((t) => /[\u4e00-\u9fff]/.test(t))
  const topics = (zhTopics.length > 0 ? zhTopics : topicTerms).slice(0, 2)

  const out: string[] = []
  for (const scene of sceneTerms) {
    for (const topic of topics) {
      const q = [topic, scene, tail].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
      if (q && !out.includes(q)) out.push(q)
      if (out.length >= maxCombos) return out
    }
  }
  return out
}

export function expandAllQueries(
  config: SearchQueryConfig,
  options?: { maxCombosPerQuery?: number },
): Array<{
  id: string
  label: string
  scopeHint: SearchQueryDef['scopeHint']
  expression: string
  searches: string[]
}> {
  const maxCombos = options?.maxCombosPerQuery ?? 6
  return config.queries
    .filter((q) => q.enabled !== false)
    .map((q) => ({
      id: q.id,
      label: q.label,
      scopeHint: q.scopeHint,
      expression: q.expression,
      searches: expandExpression(q.expression, maxCombos),
    }))
}
