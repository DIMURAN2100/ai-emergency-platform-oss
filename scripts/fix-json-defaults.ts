/** 一次性修复：新增 Json 列在既有行上的空字符串默认值 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const vulnIds = await prisma.$executeRawUnsafe(
    `UPDATE Intel SET vulnIds = '[]' WHERE vulnIds IS NULL OR vulnIds = ''`,
  )
  const affectedProducts = await prisma.$executeRawUnsafe(
    `UPDATE Intel SET affectedProducts = '[]' WHERE affectedProducts IS NULL OR affectedProducts = ''`,
  )
  console.log(`fixed vulnIds: ${vulnIds}, affectedProducts: ${affectedProducts}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
