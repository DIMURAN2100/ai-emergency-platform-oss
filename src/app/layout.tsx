import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'AI（机器人）安全应急响应平台',
  description: '多维度 AI 安全信息采集及治理平台：AI 安全态势感知 + 标准化危机信息处理流程',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
