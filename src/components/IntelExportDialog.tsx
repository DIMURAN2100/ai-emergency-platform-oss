'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  INTEL_EXPORT_FIELDS,
  INTEL_EXPORT_MAX,
  type IntelExportFieldKey,
} from '@/lib/intel-export-fields'

interface Props {
  open: boolean
  onClose: () => void
  totalMatched: number
  filters: {
    q: string
    scope: string
    dimension: string
    domainHint: string
    eventNature: string
    status: string
  }
}

export function IntelExportDialog({ open, onClose, totalMatched, filters }: Props) {
  const defaultKeys = useMemo(
    () => INTEL_EXPORT_FIELDS.filter((f) => f.defaultOn).map((f) => f.key),
    [],
  )
  const [selected, setSelected] = useState<Set<IntelExportFieldKey>>(() => new Set(defaultKeys))
  const [limitMode, setLimitMode] = useState<'all' | 'custom'>('all')
  const [customLimit, setCustomLimit] = useState(100)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setError(null)
      setExporting(false)
    }
  }, [open])

  if (!open) return null

  const toggle = (key: IntelExportFieldKey) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        if (next.size <= 1) return prev
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const selectAll = () => setSelected(new Set(INTEL_EXPORT_FIELDS.map((f) => f.key)))
  const selectDefault = () => setSelected(new Set(defaultKeys))
  const clearAll = () => {
    const first = defaultKeys[0] ?? INTEL_EXPORT_FIELDS[0].key
    setSelected(new Set([first]))
  }

  const effectiveLimit =
    limitMode === 'all'
      ? Math.min(totalMatched, INTEL_EXPORT_MAX)
      : Math.min(Math.max(1, customLimit), INTEL_EXPORT_MAX, totalMatched || INTEL_EXPORT_MAX)

  const doExport = async () => {
    setExporting(true)
    setError(null)
    try {
      const res = await fetch('/api/intel/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: [...selected],
          limit: limitMode === 'all' ? -1 : customLimit,
          q: filters.q || undefined,
          scope: filters.scope || undefined,
          dimension: filters.dimension || undefined,
          domainHint: filters.domainHint || undefined,
          eventNature: filters.eventNature || undefined,
          status: filters.status || undefined,
          minScore: 0,
        }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(data?.error || `导出失败（HTTP ${res.status}）`)
      }
      const blob = await res.blob()
      const disp = res.headers.get('Content-Disposition') || ''
      const match = /filename="([^"]+)"/.exec(disp)
      const filename = match?.[1] || `intel-export.xlsx`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : '导出失败')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-shell shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div>
            <div className="text-[15px] font-semibold">导出情报库</div>
            <div className="mt-0.5 text-[12px] text-ink-dim">
              按当前筛选条件导出 · 匹配约 {totalMatched} 条 · 单次上限 {INTEL_EXPORT_MAX}
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            关闭
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
          <section>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium">导出字段</span>
              <span className="text-[12px] text-ink-dim">
                已选 {selected.size}/{INTEL_EXPORT_FIELDS.length}
              </span>
              <button type="button" className="btn btn-sm" onClick={selectAll}>
                全选
              </button>
              <button type="button" className="btn btn-sm" onClick={selectDefault}>
                默认
              </button>
              <button type="button" className="btn btn-sm" onClick={clearAll}>
                最少
              </button>
            </div>
            <div className="grid max-h-[280px] grid-cols-2 gap-1 overflow-auto rounded-lg border border-line bg-panel-2/40 p-2 sm:grid-cols-3">
              {INTEL_EXPORT_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-[12px] hover:bg-panel-2"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={selected.has(field.key)}
                    onChange={() => toggle(field.key)}
                  />
                  <span>
                    <span className="font-mono text-[11px] text-cyan">{field.key}</span>
                    <span className="text-ink-soft">（{field.labelZh}）</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-2 text-[13px] font-medium">导出条数</div>
            <div className="flex flex-wrap items-center gap-4 text-[13px]">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="limitMode"
                  checked={limitMode === 'all'}
                  onChange={() => setLimitMode('all')}
                />
                当前筛选全部（{Math.min(totalMatched, INTEL_EXPORT_MAX)} 条）
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="limitMode"
                  checked={limitMode === 'custom'}
                  onChange={() => setLimitMode('custom')}
                />
                自定义
                <input
                  type="number"
                  className="field w-24"
                  min={1}
                  max={INTEL_EXPORT_MAX}
                  value={customLimit}
                  disabled={limitMode !== 'custom'}
                  onChange={(e) => setCustomLimit(Number(e.target.value) || 1)}
                />
                条
              </label>
            </div>
            <div className="mt-2 text-[12px] text-ink-dim">预计导出约 {effectiveLimit} 条 · 表头为「英文字段（中文）」</div>
          </section>

          {error ? <div className="rounded border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger">{error}</div> : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" className="btn" onClick={onClose} disabled={exporting}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={exporting || selected.size === 0 || totalMatched === 0}
            onClick={() => void doExport()}
          >
            {exporting ? '导出中…' : '导出 Excel'}
          </button>
        </div>
      </div>
    </div>
  )
}
