/**
 * Fetch article HTML and extract readable plain text for intel pipelines.
 * No heavy readability deps — best-effort strip + cleanup.
 */

const USER_AGENT =
  'LonggangAISecurityBot/1.0 (+https://longgang.gov.cn; article-body-fetch)'

export type RawBodyStatus = 'ok' | 'failed' | 'skipped'

export interface ArticleBodyResult {
  rawBody: string | null
  rawBodyStatus: RawBodyStatus
  rawBodyError: string | null
  rawBodyChars: number
  materialLinks: string[]
  contentType: string | null
}

const MAX_RAW_CHARS = 12_000
const MAX_HTML_BYTES = 2_000_000
const FETCH_TIMEOUT_MS = 18_000

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = Number.parseInt(h, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
}

function extractLinks(html: string, baseUrl: string): string[] {
  const hrefs = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]?.trim() ?? '')
  const out: string[] = []
  const seen = new Set<string>()
  for (const href of hrefs) {
    if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) {
      continue
    }
    let abs: string
    try {
      abs = new URL(href, baseUrl).toString()
    } catch {
      continue
    }
    if (!/^https?:\/\//i.test(abs)) continue
    // Prefer advisory / PDF / official docs; keep volume small
    const lower = abs.toLowerCase()
    const useful =
      /\.(pdf)(\?|$)/i.test(lower) ||
      /cve|advisory|security|bulletin|notice|公告|通告|漏洞/.test(lower) ||
      abs === baseUrl
    if (!useful && out.length >= 8) continue
    if (seen.has(abs)) continue
    seen.add(abs)
    out.push(abs)
    if (out.length >= 12) break
  }
  return out
}

/** Prefer article/main blocks when present; otherwise use whole body. */
function pickMainHtml(html: string): string {
  const patterns = [
    /<article\b[^>]*>([\s\S]*?)<\/article>/i,
    /<main\b[^>]*>([\s\S]*?)<\/main>/i,
    /<(?:div|section)[^>]*(?:class|id)=["'][^"']*(?:article|post-content|entry-content|content-body|article-content|post-body)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section)>/i,
  ]
  for (const re of patterns) {
    const m = html.match(re)
    if (m?.[1] && m[1].replace(/<[^>]+>/g, '').trim().length > 200) {
      return m[1]
    }
  }
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)
  return body?.[1] ?? html
}

export function htmlToPlainText(html: string): string {
  let text = pickMainHtml(html)
  text = text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|br|blockquote|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  text = decodeHtmlEntities(text)
  text = text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
  return text
}

async function fetchHtml(url: string): Promise<{ html: string; contentType: string | null }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const contentType = response.headers.get('content-type') ?? null
    const buf = Buffer.from(await response.arrayBuffer())
    if (buf.byteLength > MAX_HTML_BYTES) {
      throw new Error(`response too large (${buf.byteLength} bytes)`)
    }
    const charset =
      /charset=["']?([a-z0-9_-]+)/i.exec(contentType ?? '')?.[1]?.toLowerCase() ?? 'utf-8'
    let html: string
    try {
      html = new TextDecoder(charset === 'gb2312' ? 'gbk' : charset).decode(buf)
    } catch {
      html = buf.toString('utf8')
    }
    return { html, contentType }
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchArticleBody(sourceUrl: string): Promise<ArticleBodyResult> {
  const materialLinks = [sourceUrl]
  try {
    const { html, contentType } = await fetchHtml(sourceUrl)
    const ct = (contentType ?? '').toLowerCase()
    if (ct.includes('application/pdf') || /\.pdf(\?|$)/i.test(sourceUrl)) {
      return {
        rawBody: null,
        rawBodyStatus: 'failed',
        rawBodyError: 'pdf_or_binary',
        rawBodyChars: 0,
        materialLinks,
        contentType,
      }
    }
    if (ct && !ct.includes('html') && !ct.includes('xml') && !ct.includes('text/plain')) {
      return {
        rawBody: null,
        rawBodyStatus: 'failed',
        rawBodyError: `unsupported_content_type:${ct.split(';')[0]}`,
        rawBodyChars: 0,
        materialLinks,
        contentType,
      }
    }

    const plain = htmlToPlainText(html)
    const capped = plain.slice(0, MAX_RAW_CHARS)
    const extraLinks = extractLinks(html, sourceUrl).filter((u) => u !== sourceUrl)
    const links = [...new Set([...materialLinks, ...extraLinks])].slice(0, 12)

    if (capped.replace(/\s+/g, '').length < 80) {
      return {
        rawBody: capped || null,
        rawBodyStatus: 'failed',
        rawBodyError: 'extracted_text_too_short',
        rawBodyChars: capped.length,
        materialLinks: links,
        contentType,
      }
    }

    return {
      rawBody: capped,
      rawBodyStatus: 'ok',
      rawBodyError: null,
      rawBodyChars: capped.length,
      materialLinks: links,
      contentType,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      rawBody: null,
      rawBodyStatus: 'failed',
      rawBodyError: message.slice(0, 240),
      rawBodyChars: 0,
      materialLinks,
      contentType: null,
    }
  }
}

export interface RawBodyItemFields {
  rawBody: string | null
  rawBodyStatus: RawBodyStatus
  rawBodyError: string | null
  rawBodyChars: number
  materialLinks: string[]
}

export async function enrichItemsWithBodies<T extends { sourceUrl: string; materialLinks?: string[] }>(
  items: T[],
  options?: { concurrency?: number; delayMs?: number; onProgress?: (done: number, total: number, url: string) => void },
): Promise<Array<T & RawBodyItemFields>> {
  const concurrency = Math.max(1, options?.concurrency ?? 3)
  const delayMs = options?.delayMs ?? 400
  const total = items.length
  const results: Array<T & RawBodyItemFields> = new Array(total)
  let cursor = 0
  let done = 0

  async function worker() {
    while (cursor < total) {
      const index = cursor++
      const item = items[index]!
      const body = await fetchArticleBody(item.sourceUrl)
      const existing = Array.isArray(item.materialLinks) ? item.materialLinks : []
      results[index] = {
        ...item,
        rawBody: body.rawBody,
        rawBodyStatus: body.rawBodyStatus,
        rawBodyError: body.rawBodyError,
        rawBodyChars: body.rawBodyChars,
        materialLinks: [...new Set([item.sourceUrl, ...existing, ...body.materialLinks])].slice(0, 12),
      }
      done += 1
      options?.onProgress?.(done, total, item.sourceUrl)
      if (delayMs > 0) await sleep(delayMs)
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()))
  return results
}
