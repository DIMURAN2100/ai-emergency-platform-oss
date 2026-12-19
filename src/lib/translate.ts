/**
 * 译文封装：默认走「占位翻译」，便于离线演示；
 * 配置 TRANSLATE_PROVIDER + TRANSLATE_ENDPOINT + TRANSLATE_API_KEY 后自动切到真实服务。
 */

export interface TranslateResult {
  text: string
  provider: string
}

async function translateViaHttp(text: string, endpoint: string, apiKey: string): Promise<string> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ text, source: 'auto', target: 'zh' }),
  })

  if (!response.ok) {
    throw new Error(`翻译服务返回 ${response.status}`)
  }

  const data = (await response.json()) as { translation?: string; text?: string; data?: { text?: string } }
  const translated = data.translation ?? data.text ?? data.data?.text
  if (!translated) throw new Error('翻译服务响应缺少译文字段')
  return translated
}

/** 中文原文直接返回 null（无需翻译） */
export async function translateToZh(
  text: string,
  language: string,
): Promise<TranslateResult | null> {
  if (!text.trim()) return null
  if (language === 'zh') return null

  const provider = process.env.TRANSLATE_PROVIDER?.trim()
  const endpoint = process.env.TRANSLATE_ENDPOINT?.trim()
  const apiKey = process.env.TRANSLATE_API_KEY?.trim()

  if (provider && endpoint && apiKey) {
    try {
      return { text: await translateViaHttp(text, endpoint, apiKey), provider }
    } catch (error) {
      console.warn('[translate] 调用失败，回退占位译文：', error instanceof Error ? error.message : error)
    }
  }

  return { text: `[待人工校译] ${text}`, provider: 'placeholder' }
}

/** 简单语种探测：含中日韩字符视为中文 */
export function detectLanguage(text: string): 'zh' | 'en' {
  return /[\u4e00-\u9fff]/.test(text) ? 'zh' : 'en'
}
