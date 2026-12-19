import { PrismaClient } from '@prisma/client'
import {
  findStartNode,
  flattenFormFields,
  resolveNodeForms,
  validateRequiredFields,
} from '../src/lib/forms'
import { resolveNextNode } from '../src/lib/flow'

const prisma = new PrismaClient()

async function main() {
  const et = await prisma.eventType.findUnique({
    where: { id: 'T05-A' },
    include: {
      flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
      formFields: { orderBy: { seq: 'asc' } },
      forms: { orderBy: { seq: 'asc' } },
    },
  })
  if (!et) throw new Error('T05-A missing')
  const start = findStartNode(et.flowTemplate.nodes)!
  const forms = resolveNodeForms(start.code, start.formIds, et.forms, et.formFields)
  const fields = flattenFormFields(forms)
  const values = {
    reportChannel: 'phone',
    eventLevel: 2,
    enterpriseName: '测',
    reporterName: '张',
    reporterPhone: '1',
    title: '标题测试',
    description: '描述测试',
    robot_model: 'm',
    robot_sn: 's',
    site_location: 'loc',
    robot_form: '工业臂',
  }
  console.log(
    JSON.stringify(
      {
        start: start.code,
        formCodes: forms.map((f) => f.code),
        requiredErrors: validateRequiredFields(fields, values, start.code),
        next: resolveNextNode(start, et.flowTemplate.nodes as never, { level: 2, extra: {} })?.code,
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
  .finally(() => prisma.$disconnect())
