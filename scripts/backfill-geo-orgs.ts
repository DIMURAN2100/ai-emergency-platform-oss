/**
 * 为已入库情报补全/清洗 精准提及地（geoDomestic/country/province/city/district/region）与 orgs。
 *   npm run intel:backfill-geo
 *
 * 规则：
 * - 国家、省、市、区县分字段；禁止把「中东/亚太」等大区写入城市
 * - 国内：尽量补全省+市+区县；本市：广东/本市/本区区
 * - region 仅作兼容展示 = city || province
 */
import { PrismaClient } from '@prisma/client'
import { inferGeoFromText, inferScopeFromGeo } from '../src/lib/geo'
import { asStringArray } from '../src/lib/json-utils'

const prisma = new PrismaClient()

const ORG_DICT: Array<{ match: RegExp; name: string; country?: string }> = [
  { match: /\bOpenAI\b|openai/i, name: 'OpenAI', country: '美国' },
  { match: /\bAnthropic\b|Claude\b/i, name: 'Anthropic', country: '美国' },
  { match: /\bGoogle\b|Gemini\b/i, name: 'Google', country: '美国' },
  { match: /Hugging\s*Face/i, name: 'Hugging Face', country: '美国' },
  { match: /\bNVIDIA\b|英伟达/i, name: 'NVIDIA', country: '美国' },
  { match: /\bMicrosoft\b|微软/i, name: 'Microsoft', country: '美国' },
  { match: /\bMeta\b/i, name: 'Meta', country: '美国' },
  { match: /\bMIT\b|Technology Review/i, name: 'MIT', country: '美国' },
  { match: /\bCISA\b/i, name: 'CISA', country: '美国' },
  { match: /\bNIST\b/i, name: 'NIST', country: '美国' },
  { match: /国家网信办|网信办|CAC/i, name: '国家网信办', country: '中国' },
  { match: /工信部|工业和信息化部/i, name: '工信部', country: '中国' },
  { match: /发改委/, name: '发改委', country: '中国' },
  { match: /奇安信/, name: '奇安信', country: '中国' },
  { match: /深信服/, name: '深信服', country: '中国' },
  { match: /天融信/, name: '天融信', country: '中国' },
  { match: /华为/, name: '华为', country: '中国' },
  { match: /腾讯/, name: '腾讯', country: '中国' },
  { match: /安全客|嘶吼|SecWiki/i, name: '国内安全媒体', country: '中国' },
]

function haystackOf(row: {
  title: string
  translatedZh: string | null
  summary: string | null
  analysisSummary: string | null
  tags: unknown
  sourcePlatform: string
}): string {
  return [
    row.title,
    row.translatedZh,
    row.summary,
    row.analysisSummary,
    asStringArray(row.tags).join(' '),
    row.sourcePlatform,
  ]
    .filter(Boolean)
    .join(' ')
}

async function main() {
  const rows = await prisma.intel.findMany()
  let updated = 0

  for (const row of rows) {
    const hay = haystackOf(row)
    const orgs = new Set(asStringArray(row.orgs))
    let hintCountry: string | null = row.country

    for (const item of ORG_DICT) {
      if (item.match.test(hay)) {
        orgs.add(item.name)
        if (!hintCountry && item.country) hintCountry = item.country
      }
    }

    const geo = inferGeoFromText({
      text: hay,
      scope: row.scope,
      country: hintCountry,
      province: row.province,
      city: row.city,
      district: row.district,
      region: row.region,
    })

    // 境外机构类情报：无明确城市时不要瞎填城市
    if (geo.country && geo.country !== '中国' && !geo.city) {
      // keep province if any (州)，city 可空
    }

    const scope = inferScopeFromGeo(geo, row.scope)
    const nextOrgs = [...orgs]

    const same =
      row.geoDomestic === geo.geoDomestic &&
      row.country === geo.country &&
      row.province === geo.province &&
      row.city === geo.city &&
      row.district === geo.district &&
      row.region === geo.region &&
      row.scope === scope &&
      JSON.stringify(asStringArray(row.orgs).sort()) === JSON.stringify([...nextOrgs].sort())

    if (same) continue

    await prisma.intel.update({
      where: { id: row.id },
      data: {
        geoDomestic: geo.geoDomestic,
        country: geo.country,
        province: geo.province,
        city: geo.city,
        district: geo.district,
        region: geo.region,
        scope,
        orgs: nextOrgs,
      },
    })
    updated += 1
    console.log(
      `✓ ${(row.translatedZh || row.title).slice(0, 36)} | ${scope} | ${geo.country || '-'}/${geo.province || '-'}/${geo.city || '-'}/${geo.district || '-'}`,
    )
  }

  console.log(`地理/机构回填完成：更新 ${updated} 条`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
