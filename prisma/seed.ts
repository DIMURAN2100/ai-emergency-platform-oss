import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/password'
import { flowDefinitionSchema, type FlowDefinition } from '../src/lib/flow-defs'
import { enrichFlowDefinition } from '../src/lib/flow-enrich'
import { buildPhase1SubtypeDefinitions } from '../src/lib/tx-subtype-defs'
import {
  commonIntakeFieldDefs,
  T05_FORM_SPECS,
  T05_NODE_FORMS,
  t05SubtypeFormSpecs,
  t05SubtypeNodeForms,
} from '../src/lib/forms'
import { buildT05SubtypeDefinitions, T05_SUBTYPE_META } from '../src/lib/t05-subtype-defs'
import { LEVEL_RESPONSE_HOURS, RISK_SCORE_THRESHOLD } from '../src/lib/constants'
import { evaluateCondition } from '../src/lib/flow'
import { tagIntel } from '../src/lib/intel-tagging'
import { INTEL_POOL } from './seed/intel-pool'
import { DEMO_CONTACTS, DEMO_ENTERPRISES, FIELD_SAMPLES, fallbackValue } from './seed/demo-values'

const prisma = new PrismaClient()
const FLOW_DIR = join(process.cwd(), 'prisma', 'seed', 'flows')

/** 可复现的伪随机数，保证每次 seed 结果一致 */
function makeRandom(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
}
const random = makeRandom(20260730)

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(random() * list.length) % list.length]
}

function jitter(base: number, spread: number): number {
  return Math.max(0, Math.min(100, Math.round(base + (random() - 0.5) * spread * 2)))
}

function daysAgo(days: number, hour = 9, minute = 0): Date {
  const date = new Date()
  date.setDate(date.getDate() - days)
  date.setHours(hour, minute, 0, 0)
  return date
}

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex')
}

function loadFlowDefinitions(): FlowDefinition[] {
  const files = readdirSync(FLOW_DIR).filter((name) => name.endsWith('.json')).sort()
  const fromJson = files.map((name) => {
    const raw = JSON.parse(readFileSync(join(FLOW_DIR, name), 'utf8'))
    const parsed = flowDefinitionSchema.safeParse(raw)
    if (!parsed.success) {
      throw new Error(`流程定义 ${name} 校验失败：${parsed.error.issues[0]?.message}`)
    }
    // 注入研判分支、结案/复盘字段、T05 总类增强等
    const enriched = enrichFlowDefinition(parsed.data)
    const again = flowDefinitionSchema.safeParse(enriched)
    if (!again.success) {
      throw new Error(`流程增强后 ${name} 校验失败：${again.error.issues[0]?.message}`)
    }
    return again.data
  })

  // 方式 A：T05-A…G 七小类独立流程（与可导入包对齐）
  const t05Subtypes = buildT05SubtypeDefinitions().map((def) => {
    const enriched = enrichFlowDefinition(def)
    const again = flowDefinitionSchema.safeParse(enriched)
    if (!again.success) {
      throw new Error(`T05 小类 ${def.eventType.code} 校验失败：${again.error.issues[0]?.message}`)
    }
    return again.data
  })

  // 十一类首批小类：各大类 2 个（基于父类 JSON 克隆增强）
  // 注意：传入未再 enrich 的原始解析结果，避免双重研判分支；生成后再统一 enrich
  const rawParents = files.map((name) => {
    const raw = JSON.parse(readFileSync(join(FLOW_DIR, name), 'utf8'))
    const parsed = flowDefinitionSchema.safeParse(raw)
    if (!parsed.success) throw new Error(`父类 ${name} 无法用于小类生成`)
    return parsed.data
  })
  const phase1Subtypes = buildPhase1SubtypeDefinitions(rawParents).map((def) => {
    const enriched = enrichFlowDefinition(def)
    const again = flowDefinitionSchema.safeParse(enriched)
    if (!again.success) {
      throw new Error(
        `小类 ${def.eventType.code} 校验失败：${again.error.issues[0]?.message}`,
      )
    }
    return again.data
  })

  return [...fromJson, ...t05Subtypes, ...phase1Subtypes]
}

async function clearAll() {
  await prisma.ticketNodeLog.deleteMany()
  await prisma.attachment.deleteMany()
  await prisma.warning.deleteMany()
  await prisma.auditLog.deleteMany()
  await prisma.ticket.deleteMany()
  await prisma.intel.deleteMany()
  await prisma.formField.deleteMany()
  await prisma.formDefinition.deleteMany()
  await prisma.eventType.deleteMany()
  await prisma.flowNode.deleteMany()
  await prisma.flowTemplate.deleteMany()
  await prisma.collectRun.deleteMany()
  await prisma.sourceSite.deleteMany()
  await prisma.user.deleteMany()
}

const DEMO_USERS = [
  { username: 'leader', displayName: '陈国栋', role: 'leader', expertise: [] },
  { username: 'analyst', displayName: '林嘉怡', role: 'analyst', expertise: ['态势研判', '舆情分析'] },
  { username: 'duty', displayName: '黄志远', role: 'duty', expertise: ['值班接报'] },
  {
    username: 'expert',
    displayName: '苏文博',
    role: 'expert',
    expertise: ['机器人安全专家', '算法安全专家', '工控安全专家'],
  },
  {
    username: 'expert2',
    displayName: '郑海欣',
    role: 'expert',
    expertise: ['数据安全专家', '合规专员', '内容安全专家'],
  },
  {
    username: 'handler',
    displayName: '梁俊辉',
    role: 'handler',
    expertise: ['控制系统工程师', '模型工程', 'OT 运维'],
  },
  {
    username: 'handler2',
    displayName: '何思远',
    role: 'handler',
    expertise: ['固件工程师', '车云/OTA 工程师', '平台 SRE'],
  },
  { username: 'admin', displayName: '平台管理员', role: 'admin', expertise: [] },
  { username: 'auditor', displayName: '审计专员', role: 'auditor', expertise: [] },
]

async function seedUsers() {
  const passwordHash = hashPassword('demo1234')
  const users = await Promise.all(
    DEMO_USERS.map((user, index) =>
      prisma.user.create({
        data: {
          username: user.username,
          displayName: user.displayName,
          passwordHash,
          role: user.role,
          expertise: user.expertise,
          phone: `0755-8991${String(2400 + index).padStart(4, '0')}`,
        },
      }),
    ),
  )
  console.log(`  用户 ${users.length} 个（密码统一 demo1234）`)
  return users
}

async function seedFlows(definitions: FlowDefinition[]) {
  for (const def of definitions) {
    const startCode =
      def.flow.nodes.find((n) => n.isStart)?.code ??
      def.flow.nodes.slice().sort((a, b) => a.seq - b.seq)[0]?.code ??
      'N1'

    const intakeDefs = commonIntakeFieldDefs(def.eventType.code)
    const fieldByKey = new Map<string, (typeof def.fields)[number]>()
    for (const field of def.fields) fieldByKey.set(field.key, field)
    for (const intake of intakeDefs) {
      if (!fieldByKey.has(intake.key)) {
        fieldByKey.set(intake.key, {
          key: intake.key,
          label: intake.label,
          type: intake.type,
          options: 'options' in intake ? intake.options : undefined,
          group: intake.group,
          seq: intake.seq,
          visibleNodes: intake.visibleNodes,
          requiredNodes: intake.requiredNodes,
          hint: intake.hint,
        })
      }
    }
    const mergedFields = [...fieldByKey.values()].sort((a, b) => a.seq - b.seq)

    const isT05 = def.eventType.code === 'T05'
    const subtypeMeta = T05_SUBTYPE_META.find((m) => m.code === def.eventType.code)
    const subtypeForms = subtypeMeta
      ? t05SubtypeNodeForms(subtypeMeta.letter, subtypeMeta.hasMedical)
      : null
    const nodeFormIds = (code: string): string[] => {
      if (subtypeForms) return subtypeForms[code] ?? []
      if (isT05) return T05_NODE_FORMS[code] ?? []
      if (code === startCode) return [`F-COMMON-${def.eventType.code}`, `F-${def.eventType.code}-ALL`]
      return [`F-${def.eventType.code}-ALL`]
    }

    const template = await prisma.flowTemplate.create({
      data: {
        code: def.flow.code,
        name: def.flow.name,
        professionalGoal: def.flow.professionalGoal,
        nodes: {
          create: def.flow.nodes.map((node) => ({
            code: node.code,
            name: node.name,
            seq: node.seq,
            ownerRole: node.ownerRole,
            ownerLabel: node.ownerLabel,
            actions: node.actions,
            slaMinutes: node.slaMinutes ?? null,
            slaFromLevel: node.slaFromLevel ?? false,
            isGate: node.isGate ?? false,
            gateField: node.gateField ?? null,
            gateMode: node.gateMode ?? 'true',
            gateHint: node.gateHint ?? null,
            isConditional: node.isConditional ?? false,
            conditionExpr: node.conditionExpr ?? null,
            parallelGroup: node.parallelGroup ?? null,
            nextCodes: node.nextCodes,
            backCodes: node.backCodes,
            statusOnEnter: node.statusOnEnter,
            isStart: node.code === startCode,
            formIds: nodeFormIds(node.code),
          })),
        },
      },
    })

    const eventType = await prisma.eventType.create({
      data: {
        id: def.eventType.id,
        code: def.eventType.code,
        name: def.eventType.name,
        seq: def.eventType.seq,
        coreCapability: def.eventType.coreCapability,
        expertRoles: def.eventType.expertRoles,
        onsiteRequired: def.eventType.onsiteRequired,
        flowTemplateId: template.id,
        formFields: {
          create: mergedFields.map((field) => ({
            key: field.key,
            label: field.label,
            type: field.type,
            options: field.options ?? undefined,
            visibleNodes: field.visibleNodes,
            requiredNodes: field.requiredNodes,
            seq: field.seq,
            group: field.group,
            hint: field.hint ?? null,
          })),
        },
      },
      include: { formFields: true },
    })

    // 物化 FormDefinition，并把字段挂到表单
    const formSpecs = subtypeMeta
      ? t05SubtypeFormSpecs(subtypeMeta.letter, subtypeMeta.hasMedical, subtypeMeta.hasRemoteCut)
      : isT05
        ? T05_FORM_SPECS
        : [
            {
              code: `F-COMMON-${def.eventType.code}`,
              name: `${def.eventType.name}·接报基础表`,
              description: '接报公共字段',
              fieldKeys: intakeDefs.map((f) => f.key),
            },
            {
              code: `F-${def.eventType.code}-ALL`,
              name: `${def.eventType.name}·处置字段包`,
              description: '类型扩展字段',
              fieldKeys: def.fields.map((f) => f.key),
            },
          ]

    const keyToFieldId = new Map(eventType.formFields.map((f) => [f.key, f.id]))
    for (let i = 0; i < formSpecs.length; i++) {
      const spec = formSpecs[i]
      const form = await prisma.formDefinition.create({
        data: {
          code: spec.code,
          name: spec.name,
          description: spec.description,
          eventTypeId: eventType.id,
          fieldKeys: spec.fieldKeys,
          seq: i + 1,
        },
      })
      // 主归属：字段首次出现的表单（便于管理端列表）；多表复用靠 fieldKeys
      for (const key of spec.fieldKeys) {
        const fieldId = keyToFieldId.get(key)
        if (!fieldId) continue
        const field = eventType.formFields.find((f) => f.id === fieldId)
        if (field?.formId) continue
        await prisma.formField.update({
          where: { id: fieldId },
          data: { formId: form.id },
        })
      }
    }
  }
  console.log(`  事件类型与流程模板 ${definitions.length} 套（含 FormDefinition）`)
}

function loadIntelSources(): Array<{
  name: string
  url: string
  scope: string
  language: string
  kind?: string
  enabled?: boolean
}> {
  const path = join(process.cwd(), 'config', 'intel-sources.json')
  const file = JSON.parse(readFileSync(path, 'utf8')) as {
    sources: Array<{
      name: string
      url: string
      scope: string
      language: string
      kind?: string
      enabled?: boolean
    }>
  }
  return file.sources.filter((s) => s.enabled !== false && (s.kind ?? 'rss') === 'rss')
}

async function seedSources() {
  const SOURCE_SITES = loadIntelSources()
  let upserted = 0
  for (const site of SOURCE_SITES) {
    const existing = await prisma.sourceSite.findFirst({ where: { url: site.url } })
    if (existing) {
      await prisma.sourceSite.update({
        where: { id: existing.id },
        data: {
          name: site.name,
          kind: site.kind ?? 'rss',
          scope: site.scope,
          language: site.language,
          enabled: true,
        },
      })
    } else {
      await prisma.sourceSite.create({
        data: {
          name: site.name,
          url: site.url,
          kind: site.kind ?? 'rss',
          scope: site.scope,
          language: site.language,
          enabled: true,
        },
      })
    }
    upserted += 1
  }
  console.log(`  采集源白名单已同步 ${upserted} 个（config/intel-sources.json，真实源配置）`)
}

/** 已有事件类型时：补字段 / 表单 / 节点 formIds，不删工单与情报 */
async function syncExistingEventType(def: FlowDefinition) {
  const startCode =
    def.flow.nodes.find((n) => n.isStart)?.code ??
    def.flow.nodes.slice().sort((a, b) => a.seq - b.seq)[0]?.code ??
    'N1'
  const intakeDefs = commonIntakeFieldDefs(def.eventType.code)
  const isT05 = def.eventType.code === 'T05'
  const subtypeMeta = T05_SUBTYPE_META.find((m) => m.code === def.eventType.code)
  const subtypeForms = subtypeMeta
    ? t05SubtypeNodeForms(subtypeMeta.letter, subtypeMeta.hasMedical)
    : null
  const nodeFormIds = (code: string): string[] => {
    if (subtypeForms) return subtypeForms[code] ?? []
    if (isT05) return T05_NODE_FORMS[code] ?? []
    if (code === startCode) return [`F-COMMON-${def.eventType.code}`, `F-${def.eventType.code}-ALL`]
    return [`F-${def.eventType.code}-ALL`]
  }

  const eventType = await prisma.eventType.findUnique({
    where: { id: def.eventType.id },
    include: {
      flowTemplate: { include: { nodes: true } },
      formFields: true,
      forms: true,
    },
  })
  if (!eventType) return

  const fieldMap = new Map(def.fields.map((f) => [f.key, f]))
  for (const intake of intakeDefs) {
    if (!fieldMap.has(intake.key)) {
      fieldMap.set(intake.key, {
        key: intake.key,
        label: intake.label,
        type: intake.type,
        options: 'options' in intake ? intake.options : undefined,
        group: intake.group,
        seq: intake.seq,
        visibleNodes: intake.visibleNodes,
        requiredNodes: intake.requiredNodes,
        hint: intake.hint,
      })
    }
  }

  for (const field of fieldMap.values()) {
    const existing = eventType.formFields.find((f) => f.key === field.key)
    if (existing) {
      await prisma.formField.update({
        where: { id: existing.id },
        data: {
          label: field.label,
          type: field.type,
          options: field.options ?? undefined,
          visibleNodes: field.visibleNodes,
          requiredNodes: field.requiredNodes,
          seq: field.seq,
          group: field.group,
          hint: field.hint ?? null,
        },
      })
    } else {
      await prisma.formField.create({
        data: {
          eventTypeId: eventType.id,
          key: field.key,
          label: field.label,
          type: field.type,
          options: field.options ?? undefined,
          visibleNodes: field.visibleNodes,
          requiredNodes: field.requiredNodes,
          seq: field.seq,
          group: field.group,
          hint: field.hint ?? null,
        },
      })
    }
  }

  // 小类流程：补齐缺失节点（不删已有工单引用的节点码）
  for (const nodeDef of def.flow.nodes) {
    const existingNode = eventType.flowTemplate.nodes.find((n) => n.code === nodeDef.code)
    if (!existingNode) {
      await prisma.flowNode.create({
        data: {
          templateId: eventType.flowTemplateId,
          code: nodeDef.code,
          name: nodeDef.name,
          seq: nodeDef.seq,
          ownerRole: nodeDef.ownerRole,
          ownerLabel: nodeDef.ownerLabel,
          actions: nodeDef.actions,
          slaMinutes: nodeDef.slaMinutes ?? null,
          slaFromLevel: nodeDef.slaFromLevel ?? false,
          isGate: nodeDef.isGate ?? false,
          gateField: nodeDef.gateField ?? null,
          gateMode: nodeDef.gateMode ?? 'true',
          gateHint: nodeDef.gateHint ?? null,
          isConditional: nodeDef.isConditional ?? false,
          conditionExpr: nodeDef.conditionExpr ?? null,
          parallelGroup: nodeDef.parallelGroup ?? null,
          nextCodes: nodeDef.nextCodes,
          backCodes: nodeDef.backCodes,
          statusOnEnter: nodeDef.statusOnEnter,
          isStart: nodeDef.code === startCode,
          formIds: nodeFormIds(nodeDef.code),
        },
      })
    }
  }

  const refreshedNodes = await prisma.flowNode.findMany({
    where: { templateId: eventType.flowTemplateId },
  })
  for (const node of refreshedNodes) {
    const defNode = def.flow.nodes.find((n) => n.code === node.code)
    await prisma.flowNode.update({
      where: { id: node.id },
      data: {
        isStart: node.code === startCode,
        formIds: nodeFormIds(node.code),
        ...(defNode
          ? {
              name: defNode.name,
              seq: defNode.seq,
              nextCodes: defNode.nextCodes,
              backCodes: defNode.backCodes,
              isGate: defNode.isGate ?? false,
              gateField: defNode.gateField ?? null,
              gateHint: defNode.gateHint ?? null,
              isConditional: defNode.isConditional ?? false,
              conditionExpr: defNode.conditionExpr ?? null,
              statusOnEnter: defNode.statusOnEnter,
              actions: defNode.actions,
            }
          : {}),
      },
    })
  }

  // 同步事件类型显示名
  await prisma.eventType.update({
    where: { id: eventType.id },
    data: {
      name: def.eventType.name,
      coreCapability: def.eventType.coreCapability,
      onsiteRequired: def.eventType.onsiteRequired,
      seq: def.eventType.seq,
    },
  })

  const formSpecs = subtypeMeta
    ? t05SubtypeFormSpecs(subtypeMeta.letter, subtypeMeta.hasMedical, subtypeMeta.hasRemoteCut)
    : isT05
      ? T05_FORM_SPECS
      : [
          {
            code: `F-COMMON-${def.eventType.code}`,
            name: `${def.eventType.name}·接报基础表`,
            description: '接报公共字段',
            fieldKeys: intakeDefs.map((f) => f.key),
          },
          {
            code: `F-${def.eventType.code}-ALL`,
            name: `${def.eventType.name}·处置字段包`,
            description: '类型扩展字段',
            fieldKeys: def.fields.map((f) => f.key),
          },
        ]

  const refreshedFields = await prisma.formField.findMany({ where: { eventTypeId: eventType.id } })
  const keyToFieldId = new Map(refreshedFields.map((f) => [f.key, f.id]))

  for (let i = 0; i < formSpecs.length; i++) {
    const spec = formSpecs[i]
    const existingForm = await prisma.formDefinition.findUnique({ where: { code: spec.code } })
    const form = existingForm
      ? await prisma.formDefinition.update({
          where: { id: existingForm.id },
          data: {
            name: spec.name,
            description: spec.description,
            eventTypeId: eventType.id,
            fieldKeys: spec.fieldKeys,
            seq: i + 1,
          },
        })
      : await prisma.formDefinition.create({
          data: {
            code: spec.code,
            name: spec.name,
            description: spec.description,
            eventTypeId: eventType.id,
            fieldKeys: spec.fieldKeys,
            seq: i + 1,
          },
        })

    for (const key of spec.fieldKeys) {
      const fieldId = keyToFieldId.get(key)
      if (!fieldId) continue
      const field = refreshedFields.find((f) => f.id === fieldId)
      if (field?.formId) continue
      await prisma.formField.update({
        where: { id: fieldId },
        data: { formId: form.id },
      })
    }
  }
}

async function syncStructure(definitions: FlowDefinition[]) {
  const missing: FlowDefinition[] = []
  let synced = 0
  for (const def of definitions) {
    const exists = await prisma.eventType.findUnique({ where: { id: def.eventType.id } })
    if (exists) {
      await syncExistingEventType(def)
      synced += 1
    } else missing.push(def)
  }
  if (missing.length > 0) {
    console.log(`  新建缺失事件类型 ${missing.length} 套…`)
    await seedFlows(missing)
  }
  console.log(
    `  结构同步：更新 ${synced} 套，新建 ${missing.length} 套（共 ${definitions.length}）`,
  )
}

async function ensureBootstrapUsers() {
  const count = await prisma.user.count()
  if (count > 0) {
    console.log(`  保留现有用户 ${count} 个（不写入演示账号）`)
    return
  }
  console.log('  库中无用户，写入引导账号（请随后改为真实账号）…')
  await seedUsers()
}

async function seedIntel() {
  type IntelCreate = {
    title: string
    summary: string
    content: string
    sourceUrl: string
    sourceUrlHash: string
    sourcePlatform: string
    publishTime: Date
    crawlTime: Date
    language: string
    translatedZh: string | null
    dimension: string
    envDimension: string[]
    cultureFacet: string[]
    scope: string
    region: string
    country: string
    orgs: string[]
    tags: string[]
    riskScore: number
    dataChannel: string
    status: string
    vulnId: string | null
    cvss: number | null
  }
  const records: IntelCreate[] = []
  const seen = new Set<string>()
  let sequence = 0

  // 近 30 天，每天铺 3～6 条，主体来自素材池并做时间与风险分抖动
  for (let day = 29; day >= 0; day -= 1) {
    const perDay = 3 + Math.floor(random() * 4)
    for (let i = 0; i < perDay; i += 1) {
      const item = INTEL_POOL[sequence % INTEL_POOL.length]
      sequence += 1

      const publishTime = daysAgo(day, 7 + Math.floor(random() * 12), Math.floor(random() * 60))
      const uniqueUrl = `${item.sourceUrl}?d=${day}-${i}`
      const hash = sha256(uniqueUrl)
      if (seen.has(hash)) continue
      seen.add(hash)

      const riskScore = jitter(item.riskBase, 8)
      const converted = riskScore >= 85 && random() > 0.55
      const tagging = tagIntel({ title: item.title, summary: item.summary })

      records.push({
        title: item.title,
        summary: item.summary,
        content: `${item.summary}\n\n（演示数据：正文节选，完整内容请访问原文链接。）`,
        sourceUrl: uniqueUrl,
        sourceUrlHash: hash,
        sourcePlatform: item.sourcePlatform,
        publishTime,
        crawlTime: new Date(publishTime.getTime() + 90 * 60_000),
        language: item.language,
        translatedZh: item.language === 'en' ? (item.translatedZh ?? item.title) : null,
        dimension: item.dimension,
        envDimension: tagging.envDimension,
        cultureFacet: tagging.cultureFacet,
        scope: item.scope,
        region: item.region,
        country: item.country,
        orgs: item.orgs,
        tags: item.tags,
        riskScore,
        dataChannel: item.scope === 'local' ? 'manual' : 'public_crawl',
        status: converted ? 'converted' : riskScore < RISK_SCORE_THRESHOLD ? 'review' : 'tagged',
        vulnId: item.vulnId ?? null,
        cvss: item.cvss ?? null,
      })
    }
  }

  await prisma.intel.createMany({ data: records })

  const runs = []
  for (let day = 6; day >= 0; day -= 1) {
    const startedAt = daysAgo(day, 9, 0)
    const fetched = 40 + Math.floor(random() * 40)
    const inserted = Math.floor(fetched * (0.3 + random() * 0.3))
    runs.push({
      channel: 'public_crawl',
      startedAt,
      finishedAt: new Date(startedAt.getTime() + 6 * 60_000),
      fetched,
      inserted,
      skipped: fetched - inserted,
      failed: Math.floor(random() * 3),
    })
  }
  await prisma.collectRun.createMany({ data: runs })

  console.log(`  演示情报 ${records.length} 条、采集运行记录 ${runs.length} 条`)
  return records.length
}

interface NodeShape {
  code: string
  name: string
  seq: number
  isGate: boolean
  gateField: string | null
  isConditional: boolean
  conditionExpr: string | null
  statusOnEnter: string
  slaMinutes: number | null
  slaFromLevel: boolean
  ownerRole: string
}

interface FieldShape {
  key: string
  label: string
  type: string
  options: unknown
  requiredNodes: unknown
}

function sampleFor(field: FieldShape): unknown {
  if (field.key in FIELD_SAMPLES) return FIELD_SAMPLES[field.key]
  const options = Array.isArray(field.options) ? (field.options as string[]) : []
  return fallbackValue(field.type, options)
}

function requiredKeysFor(fields: FieldShape[], nodeCode: string): string[] {
  return fields
    .filter((field) => {
      const nodes = Array.isArray(field.requiredNodes) ? (field.requiredNodes as string[]) : []
      return nodes.includes('*') || nodes.includes(nodeCode)
    })
    .map((field) => field.key)
}

/** 按流程顺序取出实际会经过的节点（跳过条件不成立的） */
function activePath(nodes: NodeShape[], level: number): NodeShape[] {
  return nodes
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .filter((node) => !node.isConditional || evaluateCondition(node.conditionExpr, { level, extra: {} }))
}

async function seedTickets(userIds: Record<string, string>) {
  const eventTypes = await prisma.eventType.findMany({
    include: {
      flowTemplate: { include: { nodes: true } },
      formFields: true,
    },
    orderBy: { seq: 'asc' },
  })

  let counter = 0
  let created = 0

  for (const eventType of eventTypes) {
    const nodes = eventType.flowTemplate.nodes as unknown as NodeShape[]
    const fields = eventType.formFields as unknown as FieldShape[]

    const scenarios: Array<'gate_blocked' | 'in_progress' | 'awaiting_confirm' | 'closed' | 'closed'> = [
      'gate_blocked',
      'in_progress',
      'awaiting_confirm',
      'closed',
      'closed',
    ]

    for (const scenario of scenarios) {
      const level = scenario === 'gate_blocked' ? (eventType.seq % 2 === 0 ? 2 : 1) : 2 + (counter % 3)
      const path = activePath(nodes, level)
      const gateNode = path.find((node) => node.isGate)
      const lastNode = path[path.length - 1]

      let currentNode: NodeShape
      if (scenario === 'gate_blocked') {
        currentNode = gateNode ?? path[1] ?? path[0]
      } else if (scenario === 'in_progress') {
        const gateIndex = gateNode ? path.indexOf(gateNode) : 1
        currentNode = path[Math.min(gateIndex + 1, path.length - 3)] ?? path[1]
      } else if (scenario === 'awaiting_confirm') {
        currentNode = path.find((node) => node.statusOnEnter === 'awaiting_confirm') ?? lastNode
      } else {
        currentNode = lastNode
      }

      const daysBack = scenario === 'closed' ? 2 + (counter % 26) : counter % 6
      const reportTime = daysAgo(daysBack, 8 + (counter % 10), (counter * 7) % 60)

      // 填充：当前节点之前所有节点的必填字段
      const extra: Record<string, unknown> = {}
      for (const node of path) {
        if (node.seq > currentNode.seq) break
        const isCurrent = node.code === currentNode.code
        for (const key of requiredKeysFor(fields, node.code)) {
          if (isCurrent && scenario === 'gate_blocked' && key === currentNode.gateField) continue
          const field = fields.find((f) => f.key === key)
          if (field) extra[key] = sampleFor(field)
        }
      }
      // 已结案工单补齐全部字段，便于展示完整档案
      if (scenario === 'closed') {
        for (const field of fields) extra[field.key] = sampleFor(field)
      }

      const [contactName, contactPhone] = pick(DEMO_CONTACTS)
      const enterprise = DEMO_ENTERPRISES[counter % DEMO_ENTERPRISES.length]
      const isClosed = scenario === 'closed'
      const slaMinutes = currentNode.slaFromLevel
        ? (LEVEL_RESPONSE_HOURS[level] ?? 24) * 60
        : currentNode.slaMinutes
      // 少量工单故意超时，用于演示 SLA 预警
      const overdue = !isClosed && counter % 7 === 3
      const slaBase = overdue ? new Date(Date.now() - 5 * 60 * 60_000) : new Date()
      const slaDeadline =
        isClosed || slaMinutes === null ? null : new Date(slaBase.getTime() + slaMinutes * 60_000)

      const ticketNo = `AISER-${reportTime.getFullYear()}${String(reportTime.getMonth() + 1).padStart(2, '0')}${String(reportTime.getDate()).padStart(2, '0')}-${String(counter + 1).padStart(3, '0')}`

      const assigneeId =
        currentNode.ownerRole === 'duty'
          ? userIds.duty
          : currentNode.ownerRole === 'expert'
            ? counter % 2 === 0
              ? userIds.expert
              : userIds.expert2
            : currentNode.ownerRole === 'handler'
              ? counter % 2 === 0
                ? userIds.handler
                : userIds.handler2
              : userIds.duty

      const ticket = await prisma.ticket.create({
        data: {
          ticketNo,
          reportChannel: counter % 3 === 0 ? 'intel' : counter % 3 === 1 ? 'phone' : 'self',
          reportTime,
          reporterName: contactName,
          reporterPhone: contactPhone,
          reporterOrg: enterprise,
          enterpriseName: enterprise,
          eventTypeId: eventType.id,
          eventLevel: level,
          title: buildTitle(eventType.name, scenario),
          description: buildDescription(eventType.name, eventType.coreCapability),
          impactAssessment: `影响评估：${eventType.coreCapability}相关风险，已按${level}级响应处理。`,
          responsePlan: `应对措施纲要：按「${eventType.name}」专属流程推进，重点关注硬卡点与专业复测环节。`,
          status: isClosed ? 'closed' : currentNode.statusOnEnter,
          currentNodeCode: currentNode.code,
          assigneeId: isClosed ? null : assigneeId,
          team: eventType.name,
          slaDeadline,
          extra: extra as object,
          closedAt: isClosed ? new Date(reportTime.getTime() + 36 * 60 * 60_000) : null,
          satisfaction: isClosed ? 4 + (counter % 2) : null,
        },
      })

      // 节点流转留痕
      const logs: Array<{
        ticketId: string
        nodeCode: string
        nodeName: string
        action: string
        operatorId: string | null
        remark: string | null
        createdAt: Date
      }> = []
      let cursor = reportTime.getTime()
      for (const node of path) {
        if (node.seq > currentNode.seq) break
        logs.push({
          ticketId: ticket.id,
          nodeCode: node.code,
          nodeName: node.name,
          action: 'enter',
          operatorId: assigneeId,
          remark: null,
          createdAt: new Date(cursor),
        })
        cursor += (30 + Math.floor(random() * 180)) * 60_000
        if (node.code !== currentNode.code || isClosed) {
          logs.push({
            ticketId: ticket.id,
            nodeCode: node.code,
            nodeName: node.name,
            action: 'complete',
            operatorId: assigneeId,
            remark: `${node.name} 已完成`,
            createdAt: new Date(cursor),
          })
          cursor += 20 * 60_000
        }
      }
      if (isClosed) {
        logs.push({
          ticketId: ticket.id,
          nodeCode: currentNode.code,
          nodeName: currentNode.name,
          action: 'close',
          operatorId: userIds.duty,
          remark: '工单闭环归档',
          createdAt: new Date(cursor),
        })
      }
      await prisma.ticketNodeLog.createMany({ data: logs })

      counter += 1
      created += 1
    }
  }

  console.log(`  演示工单 ${created} 条（每类含 1 条卡点阻塞、1 条处置中、1 条待确认、2 条已结案）`)
}

function buildTitle(typeName: string, scenario: string): string {
  const suffix =
    scenario === 'gate_blocked'
      ? '（处置卡点待确认）'
      : scenario === 'closed'
        ? '（已闭环）'
        : scenario === 'awaiting_confirm'
          ? '（待企业确认）'
          : '（处置中）'
  return `${typeName.replace('应急', '')}事件${suffix}`
}

function buildDescription(typeName: string, capability: string): string {
  return `企业上报${typeName.replace('应急', '')}相关异常，涉及${capability}。现场/远程初步核实后进入平台标准化处置流程，按事件类型专属节点推进。`
}

async function seedWarnings(userIds: Record<string, string>) {
  const highRiskIntel = await prisma.intel.findMany({
    where: { riskScore: { gte: 85 } },
    orderBy: { publishTime: 'desc' },
    take: 4,
  })

  const colors = ['red', 'orange', 'yellow', 'blue']
  await Promise.all(
    highRiskIntel.map((intel, index) =>
      prisma.warning.create({
        data: {
          color: colors[index % colors.length],
          title: `${intel.translatedZh ?? intel.title}`.slice(0, 60),
          content: `${intel.summary ?? ''}\n\n建议措施：辖区相关企业排查同类风险点，必要时通过 7×24 热线报送并申请技术支援。`,
          dimension: intel.dimension,
          intelId: intel.id,
          publishedBy: userIds.analyst,
          publishedAt: new Date(intel.publishTime.getTime() + 4 * 60 * 60_000),
        },
      }),
    ),
  )
  console.log(`  预警公告 ${highRiskIntel.length} 条`)
}

/**
 * 默认 SEED_MODE=structure：只同步流程/表单/采集源配置，不灌演示情报与工单，不清空真实业务数据。
 * SEED_MODE=demo：清空后写入演示用户+情报（仅本地联调，禁止对生产使用）。
 */
async function main() {
  const mode = (process.env.SEED_MODE ?? 'structure').toLowerCase()
  const definitions = loadFlowDefinitions()
  if (definitions.length < 12) {
    throw new Error(`预期至少 12 套流程定义，实际读取 ${definitions.length} 套`)
  }

  // 演示模式：SEED_MODE=demo 或 npm run db:seed:demo（脚本内再读一次 argv）
  const wantDemo =
    mode === 'demo' || process.argv.includes('--demo') || process.env.npm_lifecycle_event === 'db:seed:demo'

  if (wantDemo) {
    console.log('开始 DEMO 初始化（将清空库并写入演示情报）…')
    await clearAll()
    const users = await seedUsers()
    const userIds = Object.fromEntries(users.map((user) => [user.username, user.id]))
    await seedFlows(definitions)
    await seedSources()
    await seedIntel()
    await seedWarnings(userIds)
    await prisma.auditLog.create({
      data: {
        actorId: userIds.admin,
        action: 'seed',
        target: 'system',
        detail: { note: 'DEMO 初始化', flows: definitions.length },
      },
    })
    console.log('DEMO 初始化完成。勿用于生产。')
    return
  }

  console.log('开始结构同步（真实数据模式：不灌演示情报/工单，不 wipe 业务表）…')
  await ensureBootstrapUsers()
  await syncStructure(definitions)
  await seedSources()

  const admin = await prisma.user.findFirst({
    where: { OR: [{ role: 'admin' }, { username: 'admin' }] },
    select: { id: true },
  })
  if (admin) {
    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: 'seed_structure',
        target: 'system',
        detail: {
          note: '结构同步：流程/表单/采集源；未写入演示情报与工单',
          flows: definitions.length,
        },
      },
    })
  }

  const stats = {
    users: await prisma.user.count(),
    eventTypes: await prisma.eventType.count(),
    forms: await prisma.formDefinition.count(),
    tickets: await prisma.ticket.count(),
    intel: await prisma.intel.count(),
  }
  console.log('结构同步完成：', stats)
  console.log('情报请走真实采集/入库；工单请走接报。勿执行 db:reset（会清空真实数据）。')
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
