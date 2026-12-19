/**
 * Normalize legacy / mistaken taxonomy from automation agents
 * before Zod validation and ingest.
 */

export const THEME_DIMENSIONS = [
  'risk_mgmt',
  'model_dev',
  'sys_deploy',
  'app_runtime',
  'industry',
] as const

export type ThemeDimension = (typeof THEME_DIMENSIONS)[number]

export const ENV_DIMENSIONS = [
  'tech_dev',
  'market_demand',
  'policy_env',
  'culture_diff',
] as const

export type EnvDimension = (typeof ENV_DIMENSIONS)[number]

const THEME_SET = new Set<string>(THEME_DIMENSIONS)
const ENV_SET = new Set<string>(ENV_DIMENSIONS)

/** Wrong / legacy codes seen in automation output → theme five */
const DIMENSION_ALIASES: Record<string, ThemeDimension> = {
  risk_mgmt: 'risk_mgmt',
  model_dev: 'model_dev',
  sys_deploy: 'sys_deploy',
  app_runtime: 'app_runtime',
  industry: 'industry',
  // mistaken taxonomies
  capability_build: 'industry',
  industry_gov: 'industry',
  tech_frontier: 'model_dev',
  // env codes wrongly written into dimension
  policy_env: 'risk_mgmt',
  tech_dev: 'model_dev',
  market_demand: 'industry',
  culture_diff: 'risk_mgmt',
  policy_reg: 'risk_mgmt',
  industry_eco: 'industry',
  social_pub: 'app_runtime',
}

/** Wrong / legacy codes → env four */
const ENV_ALIASES: Record<string, EnvDimension> = {
  tech_dev: 'tech_dev',
  market_demand: 'market_demand',
  policy_env: 'policy_env',
  culture_diff: 'culture_diff',
  policy_reg: 'policy_env',
  industry_eco: 'market_demand',
  social_pub: 'culture_diff',
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function normalizeThemeDimension(
  value: unknown,
  fallback: ThemeDimension = 'risk_mgmt',
): ThemeDimension {
  const key = asString(value)
  if (!key) return fallback
  if (THEME_SET.has(key)) return key as ThemeDimension
  return DIMENSION_ALIASES[key] ?? fallback
}

export function normalizeEnvDimensions(value: unknown): EnvDimension[] {
  const list = Array.isArray(value) ? value : []
  const out: EnvDimension[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const key = asString(item)
    if (!key) continue
    const mapped = ENV_SET.has(key) ? (key as EnvDimension) : ENV_ALIASES[key]
    if (!mapped || seen.has(mapped)) continue
    seen.add(mapped)
    out.push(mapped)
  }
  if (out.length === 0) out.push('tech_dev')
  return out.slice(0, 3)
}

/**
 * If dimension was filled with an env-like code, also push that into envDimension.
 */
export function normalizeIntelItemAxes<T extends Record<string, unknown>>(item: T): T {
  const rawDim = asString(item.dimension)
  const env = normalizeEnvDimensions(item.envDimension)

  // When agent put env code into dimension, keep the env signal
  const envFromDim = ENV_ALIASES[rawDim] ?? (ENV_SET.has(rawDim) ? (rawDim as EnvDimension) : null)
  if (envFromDim && !env.includes(envFromDim)) {
    env.unshift(envFromDim)
  }

  const dimension = normalizeThemeDimension(rawDim)
  return {
    ...item,
    dimension,
    envDimension: env.slice(0, 3),
  }
}

export function normalizeAnalyzedBundle(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const bundle = raw as Record<string, unknown>
  if (!Array.isArray(bundle.items)) return raw
  return {
    ...bundle,
    items: bundle.items.map((item) =>
      item && typeof item === 'object'
        ? normalizeIntelItemAxes(item as Record<string, unknown>)
        : item,
    ),
  }
}
