#!/usr/bin/env pwsh
# 评审演示脚本 · AI（机器人）安全应急响应平台
# 用法：.\scripts\demo.ps1

$ErrorActionPreference = "Stop"
$base = if ($env:DEMO_BASE_URL) { $env:DEMO_BASE_URL } else { "http://localhost:3000" }

Write-Host "=== 应急平台一期演示脚本 ===" -ForegroundColor Cyan
Write-Host "目标：$base`n"

function Step($n, $msg) {
  Write-Host "[$n] $msg" -ForegroundColor Yellow
}

Step 1 "健康检查"
$health = Invoke-RestMethod "$base/api/health"
Write-Host "  情报: $($health.intel) 条 | 工单: $($health.tickets) 条"

Step 2 "态势大屏数据（全球视图）"
$situation = Invoke-RestMethod "$base/api/stats/situation?scope=global"
Write-Host "  近30日情报: $($situation.data.totalIntel) | 高风险: $($situation.data.highRisk)"
if ($situation.data.hotOverseas.Count -gt 0) {
  Write-Host "  境外热点: $($situation.data.hotOverseas[0].title)"
}

Step 3 "情报库检索（机器人相关）"
$intel = Invoke-RestMethod "$base/api/intel?q=机器人&minScore=0"
Write-Host "  命中: $($intel.total) 条"
$sample = $intel.items | Select-Object -First 1
if ($sample) {
  Write-Host "  示例: $($sample.translatedZh ?? $sample.title)"
  Write-Host "  详情页: $base/intel/$($sample.id)"
}

Step 4 "查找 T05 机器人安全 · 卡点阻塞工单"
$tickets = Invoke-RestMethod "$base/api/tickets?eventTypeId=T05"
$blocked = $tickets.items | Where-Object { $_.title -match "卡点" } | Select-Object -First 1
if ($blocked) {
  Write-Host "  工单: $($blocked.ticketNo) | 节点: $($blocked.currentNodeCode)"
  Write-Host "  处置页: $base/tickets/$($blocked.id)"
} else {
  Write-Host "  （未找到卡点工单，请检查 seed 数据）"
}

Step 5 "协调处置大屏"
$board = Invoke-RestMethod "$base/api/stats/board"
Write-Host "  进行中: $($board.data.openTickets) | 超时: $($board.data.overdueTickets) | SLA达标: $($board.data.slaComplianceRate)%"

Step 6 "月报导出"
Write-Host "  CSV: $base/api/reports/monthly?format=csv"

Write-Host "`n=== 人工演示路径（浏览器） ===" -ForegroundColor Cyan
Write-Host "1. 登录 $base/login （duty / demo1234）"
Write-Host "2. 态势大屏 → 全球视图 → 点击境外热点"
Write-Host "3. 情报详情 → 一键转工单 → 选「机器人安全」二级"
Write-Host "4. 工单处置 → 未填 emergency_stop_done 时推进会被拦截"
Write-Host "5. 填写急停/隔离 → 推进至控制系统审计 → 安全恢复验证 → 结案"
Write-Host "6. 协调处置大屏 / 统计报表 查看 SLA 变化"
