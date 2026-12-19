import ExcelJS from 'exceljs'
import {
  CULTURE_FACET_LABELS,
  DATA_CHANNEL_LABELS,
  DIMENSION_LABELS,
  ENV_DIMENSION_LABELS,
  INTEL_STATUS_LABELS,
  SCOPE_LABELS,
} from '@/lib/constants'
import {
  INTEL_EXPORT_FIELDS,
  exportHeader,
  type IntelExportFieldDef,
  type IntelExportFieldKey,
} from '@/lib/intel-export-fields'
import { asStringArray } from '@/lib/json-utils'

export {
  INTEL_EXPORT_FIELDS,
  INTEL_EXPORT_MAX,
  exportHeader,
  type IntelExportFieldDef,
  type IntelExportFieldKey,
} from '@/lib/intel-export-fields'

type IntelLike = Record<string, unknown>

function asText(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') return value
  return String(value)
}

function joinJsonArray(value: unknown, dict?: Record<string, string>): string {
  const arr = asStringArray(value)
  if (arr.length === 0) return ''
  return arr.map((v) => dict?.[v] ?? v).join('、')
}

export function formatExportCell(row: IntelLike, key: IntelExportFieldKey): string | number {
  switch (key) {
    case 'dimension':
      return DIMENSION_LABELS[asText(row.dimension)] ?? asText(row.dimension)
    case 'envDimension':
      return joinJsonArray(row.envDimension, ENV_DIMENSION_LABELS)
    case 'cultureFacet':
      return joinJsonArray(row.cultureFacet, CULTURE_FACET_LABELS)
    case 'scope':
      return SCOPE_LABELS[asText(row.scope)] ?? asText(row.scope)
    case 'status':
      return INTEL_STATUS_LABELS[asText(row.status)] ?? asText(row.status)
    case 'dataChannel':
      return DATA_CHANNEL_LABELS[asText(row.dataChannel)] ?? asText(row.dataChannel)
    case 'tags':
    case 'orgs':
    case 'keyEvidence':
    case 'vulnIds':
    case 'affectedProducts':
    case 'materialLinks':
      return joinJsonArray(row[key])
    case 'geoDomestic':
    case 'publishTimeReliable': {
      const v = row[key]
      if (v == null) return ''
      return v ? 'true' : 'false'
    }
    case 'publishTime':
    case 'crawlTime': {
      const v = row[key]
      if (v instanceof Date) return v.toISOString()
      return asText(v)
    }
    case 'riskScore':
    case 'confidence':
    case 'cvss': {
      const v = row[key]
      if (v == null || v === '') return ''
      return typeof v === 'number' ? v : Number(v)
    }
    default:
      return asText(row[key])
  }
}

export function resolveExportFields(fields?: string[] | null): IntelExportFieldDef[] {
  if (!fields || fields.length === 0) {
    return INTEL_EXPORT_FIELDS.filter((f) => f.defaultOn)
  }
  const wanted = new Set(fields)
  const selected = INTEL_EXPORT_FIELDS.filter((f) => wanted.has(f.key))
  return selected.length > 0 ? selected : INTEL_EXPORT_FIELDS.filter((f) => f.defaultOn)
}

export async function buildIntelWorkbook(
  rows: IntelLike[],
  fieldKeys?: string[] | null,
): Promise<ArrayBuffer> {
  const fields = resolveExportFields(fieldKeys)
  const wb = new ExcelJS.Workbook()
  wb.creator = 'ai-emergency-platform'
  wb.created = new Date()

  const sheet = wb.addWorksheet('情报导出')
  sheet.columns = fields.map((f) => ({
    header: exportHeader(f),
    key: f.key,
    width: Math.min(40, Math.max(14, exportHeader(f).length + 2)),
  }))

  const header = sheet.getRow(1)
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  header.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1F4E79' },
  }
  header.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }
  header.height = 28

  for (const row of rows) {
    const values: Record<string, string | number> = {}
    for (const f of fields) {
      values[f.key] = formatExportCell(row, f.key)
    }
    sheet.addRow(values)
  }

  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  const buffer = await wb.xlsx.writeBuffer()
  return buffer as ArrayBuffer
}
