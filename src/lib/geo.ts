/**
 * 情报「精准提及地」字段规范：
 * - geoDomestic：精准提及地是否国内（true 国内 / false 境外 / null 无法判定）
 * - country：精准提及地·国家/超国家主体（中国、美国、欧盟、多国…）
 * - province：精准提及地·省份（中国省/直辖市/自治区；境外州/邦，可空）
 * - city：精准提及地·地市（可空；国内尽量到地级市）
 * - district：精准提及地·区县（可空；国内尽量到区县，如 本区）
 * - region：兼容展示字段 = city || province（旧包可能误写大区名，需清洗）
 */

export const STANDARD_COUNTRIES = [
  '中国',
  '美国',
  '英国',
  '欧盟',
  '德国',
  '法国',
  '日本',
  '韩国',
  '以色列',
  '俄罗斯',
  '印度',
  '新加坡',
  '澳大利亚',
  '加拿大',
  '多国',
] as const

/** 不允许当作城市/省份落库的模糊大区 */
export const FORBIDDEN_GEO_LABELS = new Set([
  '中东',
  '亚太',
  '欧洲',
  '北美',
  '南美',
  '非洲',
  '全球',
  '境外',
  '国内',
  '本市',
  'worldwide',
  'global',
  'middle east',
  'asia pacific',
])

const COUNTRY_ALIASES: Array<{ match: RegExp; country: string }> = [
  { match: /中国|国内|境内|北京|上海|深圳|广东|网信办|工信部|\bCN\b|\bCHN\b/i, country: '中国' },
  { match: /美国|U\.?S\.?A?\.?|United States|华盛顿|硅谷|加州|\bUS\b|\bUSA\b/i, country: '美国' },
  { match: /英国|U\.?K\.?|United Kingdom|伦敦|\bGB\b|\bUK\b/i, country: '英国' },
  { match: /欧盟|欧洲议会|European Union|\bEU\b/i, country: '欧盟' },
  { match: /德国|柏林|\bDE\b|\bDEU\b/i, country: '德国' },
  { match: /法国|巴黎|\bFR\b|\bFRA\b/i, country: '法国' },
  { match: /日本|东京|\bJP\b|\bJPN\b/i, country: '日本' },
  { match: /韩国|首尔|\bKR\b|\bKOR\b/i, country: '韩国' },
  { match: /以色列|\bIL\b|\bISR\b/i, country: '以色列' },
  { match: /俄罗斯|莫斯科|\bRU\b|\bRUS\b/i, country: '俄罗斯' },
  { match: /印度|\bIN\b|\bIND\b/i, country: '印度' },
  { match: /新加坡|\bSG\b|\bSGP\b/i, country: '新加坡' },
  { match: /澳大利亚|澳洲|\bAU\b|\bAUS\b/i, country: '澳大利亚' },
  { match: /加拿大|\bCA\b|\bCAN\b/i, country: '加拿大' },
  { match: /荷兰|\bNL\b|\bNLD\b/i, country: '荷兰' },
  { match: /瑞士|\bCH\b|\bCHE\b/i, country: '瑞士' },
  { match: /比利时|\bBE\b|\bBEL\b/i, country: '比利时' },
  { match: /西班牙|\bES\b|\bESP\b/i, country: '西班牙' },
  { match: /意大利|\bIT\b|\bITA\b/i, country: '意大利' },
  { match: /瑞典|\bSE\b|\bSWE\b/i, country: '瑞典' },
  { match: /巴西|\bBR\b|\bBRA\b/i, country: '巴西' },
  { match: /多国|全球|跨国|worldwide|global/i, country: '多国' },
]

/** ISO 3166-1 alpha-2 / 常见缩写 → 中文国名（大屏热力与列表展示用） */
const ISO_COUNTRY_ZH: Record<string, string> = {
  CN: '中国',
  CHN: '中国',
  US: '美国',
  USA: '美国',
  GB: '英国',
  UK: '英国',
  GBR: '英国',
  EU: '欧盟',
  DE: '德国',
  DEU: '德国',
  FR: '法国',
  FRA: '法国',
  JP: '日本',
  JPN: '日本',
  KR: '韩国',
  KOR: '韩国',
  IL: '以色列',
  ISR: '以色列',
  RU: '俄罗斯',
  RUS: '俄罗斯',
  IN: '印度',
  IND: '印度',
  SG: '新加坡',
  SGP: '新加坡',
  AU: '澳大利亚',
  AUS: '澳大利亚',
  CA: '加拿大',
  CAN: '加拿大',
  NL: '荷兰',
  NLD: '荷兰',
  CH: '瑞士',
  CHE: '瑞士',
  BE: '比利时',
  BEL: '比利时',
  ES: '西班牙',
  ESP: '西班牙',
  IT: '意大利',
  ITA: '意大利',
  SE: '瑞典',
  SWE: '瑞典',
  BR: '巴西',
  BRA: '巴西',
  TW: '中国台湾',
  HK: '中国香港',
  MO: '中国澳门',
}

/** 中国区县映射（区县 → 地市 → 省）；命中即同时确定 city/province */
const CN_DISTRICT: Array<{ match: RegExp; district: string; city: string; province: string }> = [
  { match: /本区/, district: '本区', city: '深圳', province: '广东' },
  { match: /坪山/, district: '坪山区', city: '深圳', province: '广东' },
  { match: /南山区|深圳.{0,6}南山/, district: '南山区', city: '深圳', province: '广东' },
  { match: /福田/, district: '福田区', city: '深圳', province: '广东' },
  { match: /罗湖/, district: '罗湖区', city: '深圳', province: '广东' },
  { match: /宝安/, district: '宝安区', city: '深圳', province: '广东' },
  { match: /龙华区|深圳.{0,6}龙华/, district: '龙华区', city: '深圳', province: '广东' },
  { match: /光明区/, district: '光明区', city: '深圳', province: '广东' },
  { match: /盐田/, district: '盐田区', city: '深圳', province: '广东' },
  { match: /大鹏新区/, district: '大鹏新区', city: '深圳', province: '广东' },
  { match: /海淀/, district: '海淀区', city: '北京', province: '北京' },
  { match: /朝阳区/, district: '朝阳区', city: '北京', province: '北京' },
  { match: /中关村/, district: '海淀区', city: '北京', province: '北京' },
  { match: /浦东/, district: '浦东新区', city: '上海', province: '上海' },
  { match: /徐汇/, district: '徐汇区', city: '上海', province: '上海' },
  { match: /天河区/, district: '天河区', city: '广州', province: '广东' },
  { match: /黄埔区/, district: '黄埔区', city: '广州', province: '广东' },
  { match: /滨江区/, district: '滨江区', city: '杭州', province: '浙江' },
  { match: /余杭/, district: '余杭区', city: '杭州', province: '浙江' },
]

/** 中国省市映射（城市 → 省） */
const CN_CITY_PROVINCE: Array<{ match: RegExp; city: string; province: string }> = [
  { match: /深圳/, city: '深圳', province: '广东' },
  { match: /广州/, city: '广州', province: '广东' },
  { match: /东莞/, city: '东莞', province: '广东' },
  { match: /珠海/, city: '珠海', province: '广东' },
  { match: /北京/, city: '北京', province: '北京' },
  { match: /上海/, city: '上海', province: '上海' },
  { match: /天津/, city: '天津', province: '天津' },
  { match: /重庆/, city: '重庆', province: '重庆' },
  { match: /杭州/, city: '杭州', province: '浙江' },
  { match: /宁波/, city: '宁波', province: '浙江' },
  { match: /南京/, city: '南京', province: '江苏' },
  { match: /苏州/, city: '苏州', province: '江苏' },
  { match: /成都/, city: '成都', province: '四川' },
  { match: /武汉/, city: '武汉', province: '湖北' },
  { match: /西安/, city: '西安', province: '陕西' },
  { match: /合肥/, city: '合肥', province: '安徽' },
  { match: /长沙/, city: '长沙', province: '湖南' },
  { match: /郑州/, city: '郑州', province: '河南' },
  { match: /青岛/, city: '青岛', province: '山东' },
  { match: /济南/, city: '济南', province: '山东' },
  { match: /厦门/, city: '厦门', province: '福建' },
  { match: /福州/, city: '福州', province: '福建' },
  { match: /沈阳/, city: '沈阳', province: '辽宁' },
  { match: /大连/, city: '大连', province: '辽宁' },
  { match: /哈尔滨/, city: '哈尔滨', province: '黑龙江' },
  { match: /长春/, city: '长春', province: '吉林' },
  { match: /昆明/, city: '昆明', province: '云南' },
  { match: /贵阳/, city: '贵阳', province: '贵州' },
  { match: /南宁/, city: '南宁', province: '广西' },
  { match: /海口/, city: '海口', province: '海南' },
  { match: /乌鲁木齐/, city: '乌鲁木齐', province: '新疆' },
  { match: /拉萨/, city: '拉萨', province: '西藏' },
  { match: /银川/, city: '银川', province: '宁夏' },
  { match: /西宁/, city: '西宁', province: '青海' },
  { match: /呼和浩特/, city: '呼和浩特', province: '内蒙古' },
]

const CN_PROVINCE_ONLY: Array<{ match: RegExp; province: string }> = [
  { match: /广东省?/, province: '广东' },
  { match: /浙江省?/, province: '浙江' },
  { match: /江苏省?/, province: '江苏' },
  { match: /山东省?/, province: '山东' },
  { match: /四川省?/, province: '四川' },
  { match: /湖北省?/, province: '湖北' },
  { match: /湖南省?/, province: '湖南' },
  { match: /河南省?/, province: '河南' },
  { match: /福建省?/, province: '福建' },
  { match: /安徽省?/, province: '安徽' },
  { match: /河北省?/, province: '河北' },
  { match: /辽宁省?/, province: '辽宁' },
  { match: /吉林省?/, province: '吉林' },
  { match: /黑龙江省?/, province: '黑龙江' },
  { match: /云南省?/, province: '云南' },
  { match: /贵州省?/, province: '贵州' },
  { match: /广西/, province: '广西' },
  { match: /海南省?/, province: '海南' },
  { match: /山西省?/, province: '山西' },
  { match: /陕西省?/, province: '陕西' },
  { match: /江西省?/, province: '江西' },
  { match: /甘肃省?/, province: '甘肃' },
  { match: /青海省?/, province: '青海' },
  { match: /台湾/, province: '台湾' },
  { match: /香港/, province: '香港' },
  { match: /澳门/, province: '澳门' },
]

const GLOBAL_CITY: Array<{ match: RegExp; city: string; province?: string; country: string }> = [
  { match: /San Francisco|旧金山|硅谷/i, city: '旧金山', province: '加利福尼亚', country: '美国' },
  { match: /Seattle|西雅图/i, city: '西雅图', province: '华盛顿州', country: '美国' },
  { match: /New York|纽约/i, city: '纽约', province: '纽约州', country: '美国' },
  { match: /Washington(?!\s*State)|华盛顿/i, city: '华盛顿', country: '美国' },
  { match: /London|伦敦/i, city: '伦敦', country: '英国' },
  { match: /Paris|巴黎/i, city: '巴黎', country: '法国' },
  { match: /Berlin|柏林/i, city: '柏林', country: '德国' },
  { match: /Tokyo|东京/i, city: '东京', country: '日本' },
  { match: /Seoul|首尔/i, city: '首尔', country: '韩国' },
  { match: /Singapore|新加坡/i, city: '新加坡', country: '新加坡' },
]

export interface GeoFields {
  /** 精准提及地是否国内 */
  geoDomestic: boolean | null
  country: string | null
  province: string | null
  city: string | null
  district: string | null
  /** 兼容旧字段：city || province */
  region: string | null
}

/** 由国家推断「是否国内」：中国 → true；明确境外国家 → false；多国/未知 → null */
export function geoDomesticOf(country: string | null | undefined): boolean | null {
  if (!country) return null
  if (country === '中国') return true
  if (country === '多国') return null
  return false
}

export function isForbiddenGeoLabel(value: string | null | undefined): boolean {
  if (!value) return false
  return FORBIDDEN_GEO_LABELS.has(value.trim().toLowerCase()) || FORBIDDEN_GEO_LABELS.has(value.trim())
}

export function normalizeGeoLabel(value: string | null | undefined): string | null {
  const text = value?.trim()
  if (!text) return null
  if (isForbiddenGeoLabel(text)) return null
  return text
}

/**
 * 国家字段展示/统计归一：ISO 代码、英文别名、中文名 → 统一中文，
 * 避免大屏同时出现 CN 与「中国」、US 与「美国」。
 */
export function normalizeCountryLabel(value: string | null | undefined): string | null {
  const text = normalizeGeoLabel(value)
  if (!text) return null

  const isoHit = ISO_COUNTRY_ZH[text.toUpperCase()]
  if (isoHit) return isoHit

  for (const item of COUNTRY_ALIASES) {
    if (item.match.test(text)) return item.country
  }

  // 纯拉丁缩写且未收录：不直接上大屏（避免英文噪点）
  if (/^[A-Za-z]{2,3}$/.test(text)) return null

  return text
}

export function displayRegion(geo: Pick<GeoFields, 'city' | 'province' | 'region'>): string | null {
  return normalizeGeoLabel(geo.city) || normalizeGeoLabel(geo.province) || normalizeGeoLabel(geo.region)
}

export function inferGeoFromText(input: {
  text: string
  scope?: string | null
  country?: string | null
  province?: string | null
  city?: string | null
  district?: string | null
  region?: string | null
}): GeoFields {
  const text = input.text
  let country = normalizeCountryLabel(input.country)
  let province = normalizeGeoLabel(input.province)
  let city = normalizeGeoLabel(input.city)
  let district = normalizeGeoLabel(input.district)
  const legacyRegion = normalizeGeoLabel(input.region)

  // 旧数据可能把区县写在 city（如 city=本区），先归一到区县
  if (city && !district) {
    const hitDistrict = CN_DISTRICT.find(
      (item) => item.district === city || item.district.replace(/[区县]|新区$/g, '') === city,
    )
    if (hitDistrict) {
      district = hitDistrict.district
      city = hitDistrict.city
      province = province || hitDistrict.province
      country = country || '中国'
    }
  }

  // 旧 region 若像城市/省则承接；若是「中东」等大区则丢弃
  if (!city && !province && legacyRegion) {
    const cnCity = CN_CITY_PROVINCE.find((item) => item.city === legacyRegion)
    if (cnCity) {
      city = cnCity.city
      province = cnCity.province
      country = country || '中国'
    } else if (CN_PROVINCE_ONLY.some((item) => item.province === legacyRegion)) {
      province = legacyRegion
      country = country || '中国'
    } else if (!isForbiddenGeoLabel(legacyRegion)) {
      // 境外城市名等：暂作 city
      city = legacyRegion
    }
  }

  if (!district) {
    for (const item of CN_DISTRICT) {
      if (item.match.test(text)) {
        district = item.district
        city = city || item.city
        province = province || item.province
        country = country || '中国'
        break
      }
    }
  }

  for (const item of CN_CITY_PROVINCE) {
    if (item.match.test(text)) {
      city = city || item.city
      province = province || item.province
      country = country || '中国'
      break
    }
  }

  if (!province) {
    for (const item of CN_PROVINCE_ONLY) {
      if (item.match.test(text)) {
        province = item.province
        country = country || '中国'
        break
      }
    }
  }

  for (const item of GLOBAL_CITY) {
    if (item.match.test(text)) {
      city = city || item.city
      province = province || item.province || null
      country = country || item.country
      break
    }
  }

  if (!country) {
    for (const item of COUNTRY_ALIASES) {
      if (item.match.test(text)) {
        country = item.country
        break
      }
    }
  }

  if (!country) {
    if (input.scope === 'domestic' || input.scope === 'local') country = '中国'
  }

  if (input.scope === 'local') {
    country = '中国'
    province = province || '广东'
    city = city || '深圳'
  }

  // 直辖市：省市同名时保留
  if (country === '中国' && city && !province) {
    const hit = CN_CITY_PROVINCE.find((item) => item.city === city)
    if (hit) province = hit.province
  }

  // 区县只在国内维度有意义；境外不落区县
  if (country && country !== '中国') district = null

  return {
    geoDomestic: geoDomesticOf(country),
    country,
    province,
    city,
    district,
    region: city || province,
  }
}

export function inferScopeFromGeo(
  geo: GeoFields,
  currentScope?: string | null,
): 'global' | 'domestic' | 'local' {
  if (geo.city === '深圳' || geo.district?.startsWith('本区')) {
    return 'local'
  }
  if (geo.country === '中国') return 'domestic'
  if (geo.geoDomestic === false) return 'global'
  if (currentScope === 'local' || currentScope === 'domestic' || currentScope === 'global') {
    return currentScope
  }
  return 'global'
}
