import { PrismaClient } from '@prisma/client'
import { verifyPassword } from '../src/lib/password'

const prisma = new PrismaClient()

async function main() {
  const user = await prisma.user.findUnique({ where: { username: 'duty' } })
  const count = await prisma.user.count()
  console.log(
    JSON.stringify(
      {
        userCount: count,
        dutyFound: Boolean(user),
        dutyActive: user?.active ?? false,
        passwordOk: user ? verifyPassword('demo1234', user.passwordHash) : false,
      },
      null,
      2,
    ),
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
