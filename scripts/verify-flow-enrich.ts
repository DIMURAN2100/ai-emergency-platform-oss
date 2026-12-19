import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { flowDefinitionSchema } from '../src/lib/flow-defs'
import { enrichFlowDefinition } from '../src/lib/flow-enrich'
import {
  evaluateCondition,
  resolveAdvanceNextNode,
  resolveNextNode,
  validateNodeExit,
  type FlowNodeLike,
  type FormFieldLike,
} from '../src/lib/flow'

function asFlowNodes(nodes: Array<Record<string, unknown>>): FlowNodeLike[] {
  return nodes.map((n) => ({
    ...n,
    slaMinutes: (n.slaMinutes as number | null | undefined) ?? null,
    slaFromLevel: Boolean(n.slaFromLevel),
    isGate: Boolean(n.isGate),
    gateField: (n.gateField as string | null | undefined) ?? null,
    gateMode: (n.gateMode as string | undefined) ?? 'true',
    gateHint: (n.gateHint as string | null | undefined) ?? null,
    isConditional: Boolean(n.isConditional),
    conditionExpr: (n.conditionExpr as string | null | undefined) ?? null,
    parallelGroup: (n.parallelGroup as string | null | undefined) ?? null,
  })) as FlowNodeLike[]
}

const FLOW_DIR = join(process.cwd(), 'prisma', 'seed', 'flows')

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}

const files = readdirSync(FLOW_DIR).filter((n) => n.endsWith('.json')).sort()
for (const name of files) {
  const raw = JSON.parse(readFileSync(join(FLOW_DIR, name), 'utf8'))
  const parsed = flowDefinitionSchema.parse(raw)
  const enriched = enrichFlowDefinition(parsed)
  flowDefinitionSchema.parse(enriched)
  assert(enriched.flow.nodes.some((n) => n.code === 'N2x_IGNORE'), `${name} missing IGNORE`)
  assert(enriched.fields.some((f) => f.key === 'workflow_result'), `${name} missing workflow_result`)
  console.log(`OK ${name} nodes=${enriched.flow.nodes.length} fields=${enriched.fields.length}`)
}

const t05 = enrichFlowDefinition(
  flowDefinitionSchema.parse(JSON.parse(readFileSync(join(FLOW_DIR, 'T05.json'), 'utf8'))),
)
const nodes = asFlowNodes(t05.flow.nodes as unknown as Array<Record<string, unknown>>)
const fields = t05.fields as unknown as FormFieldLike[]
const gate = nodes.find((n) => n.code === 'N2_5')!
assert(gate.gateField === 'emergency_stop_done,isolation_done', 'T05 dual gate')
const n2 = nodes.find((n) => n.code === 'N2')!
assert(
  resolveNextNode(n2, nodes, { level: 2, extra: { workflow_result: '忽略' } })?.code ===
    'N2x_IGNORE',
  'ignore branch',
)
assert(
  resolveNextNode(n2, nodes, {
    level: 2,
    extra: {
      workflow_result: '确认处置',
      robot_subtype: 'T05-F 固件/供应链漏洞（未爆发）',
    },
  })?.code === 'N3',
  'T05-F skip gate',
)
assert(
  validateNodeExit(gate, fields, {
    emergency_stop_done: 'true',
    isolation_done: 'false',
  }).some((i) => i.fieldKey === 'isolation_done'),
  'dual gate fail',
)
assert(
  evaluateCondition('field:robot_subtype!=T05-F 固件/供应链漏洞（未爆发）', {
    level: 2,
    extra: { robot_subtype: 'T05-A 人身伤害/近伤人' },
  }),
  'subtype != with spaces',
)

const t04 = enrichFlowDefinition(
  flowDefinitionSchema.parse(JSON.parse(readFileSync(join(FLOW_DIR, 'T04.json'), 'utf8'))),
)
const t04nodes = asFlowNodes(t04.flow.nodes as unknown as Array<Record<string, unknown>>)
const n4a = t04nodes.find((n) => n.code === 'N4a')!
assert(
  resolveAdvanceNextNode(n4a, t04nodes, { level: 2, extra: {} }, [])?.code === 'N4b',
  'T04 parallel: after N4a must enter N4b before N5',
)
assert(
  resolveAdvanceNextNode(n4a, t04nodes, { level: 3, extra: {} }, [])?.code === 'N5',
  'T04 parallel: level>2 skips conditional N4b',
)
assert(
  resolveAdvanceNextNode(n4a, t04nodes, { level: 2, extra: {} }, ['N4b'])?.code === 'N5',
  'T04 parallel: join to N5 after sibling done',
)

console.log('ALL CHECKS PASSED')
