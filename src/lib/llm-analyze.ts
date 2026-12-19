/**
 * 用 OpenAI 兼容 Chat Completions 对情报做双轴分析。
 * 环境变量：
 *   LLM_API_KEY（必填）
 *   LLM_BASE_URL（默认 https://api.deepseek.com/v1）
 *   LLM_MODEL（默认 deepseek-chat）
 */

import { z } from 'zod'

const analysisSchema = z.object({
  dimension: z.enum(['risk_mgmt', 'model_dev', 'sys_deploy', 'app_runtime', 'industry']),
  envDimension: z
    .array(z.enum(['tech_dev', 'market_demand', 'policy_env', 'culture_diff']))
    .min(1)
    .max(3),
  cultureFacet: z
    .array(z.enum(['regulatory_stance', 'public_acceptance', 'ethical_debate', 'media_framing']))
    .max(4)
    .default([]),
  tags: z.array(z.string()).max(8).default([]),
  riskScore: z.number().min(0).max(100),
  vulnId: z.string().nullable().optional(),
  analysisSummary: z.string().max(800),
  analysisReason: z.string().max(1200),
})

export type LlmAnalysis = z.infer<typeof analysisSchema>

export interface RawIntelForLlm {
  title: string
  summary?: string
  sourceUrl: string
  sourcePlatform: string
  language: string
}

function llmConfig() {
  const apiKey = process.env.LLM_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('缺少 LLM_API_KEY。请在 .env 或 Automation secrets 中配置 OpenAI 兼容接口密钥。')
  }
  return {
    apiKey,
    baseUrl: (process.env.LLM_BASE_URL ?? 'https://api.deepseek.com/v1').replace(/\/$/, ''),
    model: process.env.LLM_MODEL ?? 'deepseek-chat',
  }
}

const SYSTEM_PROMPT = `你是AI（机器人）安全应急响应平台的情报分析员。
对每条公开情报做结构化研判，只输出 JSON，不要 Markdown。

字段要求：
- dimension（单选）：risk_mgmt 风险管理 | model_dev 模型研发 | sys_deploy 系统部署 | app_runtime 应用运行 | industry 产业生态
- envDimension（1～3 项）：tech_dev 技术发展 | market_demand 市场需求 | policy_env 政策环境 | culture_diff 文化差异
- cultureFacet：仅当 envDimension 含 culture_diff 时填写；regulatory_stance | public_acceptance | ethical_debate | media_framing
- tags：中文短标签，最多 8 个
- riskScore：0～100，聚焦 AI/机器人安全相关度；无关资讯应 ≤35
- vulnId：有则填 CVE/CNVD 等，否则 null
- analysisSummary：中文一句话摘要（研判结论）
- analysisReason：中文简述打标依据（2～4 句）`

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const raw = fenced?.[1]?.trim() ?? trimmed
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('模型未返回 JSON 对象')
  return JSON.parse(raw.slice(start, end + 1))
}

export async function analyzeIntelWithLlm(item: RawIntelForLlm): Promise<LlmAnalysis> {
  const { apiKey, baseUrl, model } = llmConfig()

  const userPrompt = JSON.stringify(
    {
      title: item.title,
      summary: item.summary ?? '',
      sourcePlatform: item.sourcePlatform,
      sourceUrl: item.sourceUrl,
      language: item.language,
    },
    null,
    2,
  )

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `请分析以下情报并返回 JSON：\n${userPrompt}` },
      ],
    }),
  })

  const text = await response.text()
  if (!response.ok) {
    throw new Error(`LLM HTTP ${response.status}: ${text.slice(0, 400)}`)
  }

  const payload = JSON.parse(text) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = payload.choices?.[0]?.message?.content
  if (!content) throw new Error('LLM 返回为空')

  const parsed = analysisSchema.parse(extractJsonObject(content))
  if (!parsed.envDimension.includes('culture_diff')) {
    parsed.cultureFacet = []
  }
  return parsed
}

/** 串行分析，避免打满速率限制；条间短暂间隔 */
export async function analyzeIntelBatch(
  items: RawIntelForLlm[],
  options?: { delayMs?: number; onProgress?: (done: number, total: number, title: string) => void },
): Promise<Array<RawIntelForLlm & { analysis: LlmAnalysis; analyzedAt: string }>> {
  const delayMs = options?.delayMs ?? 800
  const results: Array<RawIntelForLlm & { analysis: LlmAnalysis; analyzedAt: string }> = []

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    options?.onProgress?.(i + 1, items.length, item.title)
    const analysis = await analyzeIntelWithLlm(item)
    results.push({
      ...item,
      analysis,
      analyzedAt: new Date().toISOString(),
    })
    if (i < items.length - 1) {
      await new Promise((r) => setTimeout(r, delayMs))
    }
  }
  return results
}
