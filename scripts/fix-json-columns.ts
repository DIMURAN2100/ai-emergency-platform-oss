/**
 * 修复 db push 后 Json 列出现空字符串导致 Prisma P2023 的问题，并同步流程表单结构。
 * 不删除情报/工单。
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const before = (await prisma.$queryRawUnsafe<Array<{ c: number }>>(
    `SELECT COUNT(*) as c FROM FlowNode WHERE formIds IS NULL OR formIds = '' OR formIds = 'null'`,
  ))[0]?.c

  await prisma.$executeRawUnsafe(
    `UPDATE FlowNode SET formIds = '[]' WHERE formIds IS NULL OR formIds = '' OR formIds = 'null'`,
  )
  await prisma.$executeRawUnsafe(
    `UPDATE FormDefinition SET fieldKeys = '[]' WHERE fieldKeys IS NULL OR fieldKeys = '' OR fieldKeys = 'null'`,
  )
  // options 允许 null；空串改为 null
  await prisma.$executeRawUnsafe(
    `UPDATE FormField SET options = NULL WHERE options = ''`,
  )

  const after = (await prisma.$queryRawUnsafe<Array<{ c: number }>>(
    `SELECT COUNT(*) as c FROM FlowNode WHERE formIds IS NULL OR formIds = '' OR formIds = 'null'`,
  ))[0]?.c

  console.log(`FlowNode 空 formIds：修复前 ${before} → 修复后 ${after}`)

  // 验证可读
  const sample = await prisma.flowNode.findMany({ take: 3, select: { code: true, formIds: true, isStart: true } })
  console.log('抽样节点', sample)

  const et = await prisma.eventType.findMany({
    take: 2,
    include: { flowTemplate: { include: { nodes: { take: 2 } } }, formFields: { take: 2 } },
  })
  console.log(`事件类型可读 ${et.length} 个，首个字段数探测 OK`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
