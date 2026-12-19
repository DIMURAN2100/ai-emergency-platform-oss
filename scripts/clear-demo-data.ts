/**
 * 清除情报/工单/预警等业务数据，保留：登录用户、采集源白名单、12 类流程/表单配置。
 * ⚠ 若库里已是真实情报/工单，请勿执行。仅用于清掉误灌的演示数据。
 * 用法：npm run db:clear-demo
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const before = {
    intel: await prisma.intel.count(),
    tickets: await prisma.ticket.count(),
    warnings: await prisma.warning.count(),
    collectRuns: await prisma.collectRun.count(),
    auditLogs: await prisma.auditLog.count(),
  }

  await prisma.ticketNodeLog.deleteMany()
  await prisma.attachment.deleteMany()
  await prisma.warning.deleteMany()
  await prisma.auditLog.deleteMany()
  await prisma.ticket.deleteMany()
  await prisma.intel.deleteMany()
  await prisma.collectRun.deleteMany()

  const after = {
    intel: await prisma.intel.count(),
    tickets: await prisma.ticket.count(),
    warnings: await prisma.warning.count(),
    users: await prisma.user.count(),
    sources: await prisma.sourceSite.count({ where: { enabled: true } }),
    flows: await prisma.flowTemplate.count(),
  }

  console.log('已清除演示业务数据。')
  console.log('清除前:', before)
  console.log('清除后:', after)
  console.log('保留: 用户 / 采集源 / 流程与表单。登录仍用 duty / demo1234。')
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
