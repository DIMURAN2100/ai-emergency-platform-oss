import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()
async function main() {
  const rows = await prisma.ticket.findMany({
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      ticketNo: true,
      status: true,
      currentNodeCode: true,
      assigneeId: true,
      acceptedAt: true,
      createdById: true,
      eventTypeId: true,
      title: true,
    },
  })
  console.log('count', await prisma.ticket.count())
  console.log(JSON.stringify(rows, null, 2))
}
main()
  .finally(() => prisma.$disconnect())
