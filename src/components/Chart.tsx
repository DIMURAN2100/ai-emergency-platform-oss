'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef } from 'react'
import type { EChartsOption } from 'echarts'

const ReactECharts = dynamic(() => import('echarts-for-react'), { ssr: false })

interface ChartProps {
  option: EChartsOption
  height?: number | string
  className?: string
}

export function Chart({ option, height = 280, className = '' }: ChartProps) {
  const ref = useRef<HTMLDivElement>(null)
  const instanceRef = useRef<{ resize: () => void } | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      instanceRef.current?.resize()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={ref} className={className} style={{ height }}>
      <ReactECharts
        option={option}
        style={{ height: '100%', width: '100%' }}
        notMerge
        lazyUpdate
        onChartReady={(instance) => {
          instanceRef.current = instance
        }}
      />
    </div>
  )
}

/** 深色大屏通用图表主题 */
export const chartTheme = {
  text: '#9fb0d0',
  axis: '#1e2c4a',
  colors: ['#22d3ee', '#3d7dff', '#a78bfa', '#fbbf24', '#fb923c', '#f43f5e', '#2dd4bf', '#a3e635'],
}

export function barOption(
  labels: string[],
  values: number[],
  title?: string,
): EChartsOption {
  const needRotate = labels.some((l) => l.length > 3) || labels.length > 6
  return {
    title: title ? { text: title, textStyle: { color: chartTheme.text, fontSize: 12 } } : undefined,
    grid: {
      left: 12,
      right: 12,
      top: title ? 36 : 28,
      bottom: needRotate ? 8 : 8,
      containLabel: true,
    },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: {
        show: true,
        color: chartTheme.text,
        fontSize: 11,
        interval: 0,
        hideOverlap: false,
        rotate: needRotate ? 28 : 0,
        margin: 10,
      },
      axisTick: { alignWithLabel: true },
      axisLine: { lineStyle: { color: chartTheme.axis } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: chartTheme.text, fontSize: 11 },
      splitLine: { lineStyle: { color: chartTheme.axis } },
    },
    series: [
      {
        type: 'bar',
        data: values,
        label: {
          show: true,
          position: 'top',
          color: chartTheme.text,
          fontSize: 11,
          formatter: '{c}',
        },
        itemStyle: {
          borderRadius: [4, 4, 0, 0],
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: '#22d3ee' },
              { offset: 1, color: '#3d7dff' },
            ],
          },
        },
      },
    ],
  }
}

/** 区域热力等场景：横向条保证位置名始终可见（不受底部裁切影响） */
export function namedBarOption(labels: string[], values: number[]): EChartsOption {
  const names = [...labels].reverse()
  const counts = [...values].reverse()
  return {
    grid: { left: 8, right: 36, top: 10, bottom: 6, containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'value',
      axisLabel: { color: chartTheme.text, fontSize: 10 },
      splitLine: { lineStyle: { color: chartTheme.axis } },
    },
    yAxis: {
      type: 'category',
      data: names,
      axisLabel: {
        show: true,
        color: '#c5d4f0',
        fontSize: 12,
        interval: 0,
        hideOverlap: false,
        width: 72,
        overflow: 'truncate',
      },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: chartTheme.axis } },
    },
    series: [
      {
        type: 'bar',
        data: counts,
        barMaxWidth: 18,
        label: {
          show: true,
          position: 'right',
          color: chartTheme.text,
          fontSize: 11,
          formatter: '{c}',
        },
        itemStyle: {
          borderRadius: [0, 4, 4, 0],
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 1,
            y2: 0,
            colorStops: [
              { offset: 0, color: '#3d7dff' },
              { offset: 1, color: '#22d3ee' },
            ],
          },
        },
      },
    ],
  }
}

export function lineOption(
  labels: string[],
  series: Array<{ name: string; data: number[] }>,
  opts?: { compact?: boolean },
): EChartsOption {
  const compact = opts?.compact === true
  const dense = labels.length > 14
  return {
    grid: compact
      ? { left: 4, right: 8, top: 28, bottom: 2, containLabel: true }
      : { left: 12, right: 12, top: 36, bottom: dense ? 4 : 8, containLabel: true },
    tooltip: { trigger: 'axis' },
    legend: {
      textStyle: { color: chartTheme.text, fontSize: compact ? 10 : 11 },
      top: 0,
      right: 4,
      itemWidth: 12,
      itemHeight: 8,
    },
    xAxis: {
      type: 'category',
      data: labels,
      boundaryGap: false,
      axisLabel: {
        color: chartTheme.text,
        fontSize: compact ? 9 : 10,
        hideOverlap: true,
        interval: dense ? Math.ceil(labels.length / 10) - 1 : 0,
        rotate: dense && !compact ? 28 : 0,
        margin: compact ? 6 : 10,
      },
      axisLine: { lineStyle: { color: chartTheme.axis } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: chartTheme.text, fontSize: compact ? 9 : 11 },
      splitLine: { lineStyle: { color: chartTheme.axis } },
    },
    series: series.map((s, i) => ({
      name: s.name,
      type: 'line',
      smooth: true,
      showSymbol: !dense,
      data: s.data,
      lineStyle: { color: chartTheme.colors[i % chartTheme.colors.length], width: compact ? 1.5 : 2 },
      itemStyle: { color: chartTheme.colors[i % chartTheme.colors.length] },
      areaStyle: i === 0 ? { color: 'rgba(61,125,255,0.12)' } : undefined,
    })),
  }
}

export function pieOption(labels: string[], values: number[]): EChartsOption {
  return {
    tooltip: { trigger: 'item' },
    legend: { orient: 'vertical', right: 8, top: 'center', textStyle: { color: chartTheme.text, fontSize: 11 } },
    series: [
      {
        type: 'pie',
        radius: ['42%', '68%'],
        center: ['38%', '50%'],
        label: { color: chartTheme.text, fontSize: 11 },
        data: labels.map((name, i) => ({
          name,
          value: values[i],
          itemStyle: { color: chartTheme.colors[i % chartTheme.colors.length] },
        })),
      },
    ],
  }
}

export function radarOption(labels: string[], values: number[]): EChartsOption {
  const max = Math.max(...values, 5)
  return {
    // Leave room for full Chinese axis names around a small panel
    grid: undefined,
    tooltip: {
      trigger: 'item',
      formatter: (params: unknown) => {
        const p = params as { name?: string; value?: number[] }
        if (!p.value) return ''
        return labels.map((label, i) => `${label}：${p.value?.[i] ?? 0} 件`).join('<br/>')
      },
    },
    radar: {
      radius: '58%',
      center: ['50%', '52%'],
      // Full panel for radar: show label + count on each axis
      indicator: labels.map((name, i) => ({
        name: `${name} ${values[i] ?? 0}`,
        max: max * 1.2,
      })),
      axisName: {
        color: chartTheme.text,
        fontSize: 12,
        lineHeight: 16,
        overflow: 'none',
        width: 88,
        padding: [0, 4],
      },
      axisNameGap: 10,
      splitLine: { lineStyle: { color: chartTheme.axis } },
      splitArea: { areaStyle: { color: ['rgba(16,27,51,0.4)', 'rgba(16,27,51,0.2)'] } },
    },
    series: [
      {
        type: 'radar',
        data: [
          {
            value: values,
            name: '主题五维分布',
            areaStyle: { color: 'rgba(34,211,238,0.25)' },
            lineStyle: { color: '#22d3ee' },
            itemStyle: { color: '#22d3ee' },
          },
        ],
      },
    ],
  }
}
