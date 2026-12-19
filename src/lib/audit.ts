import { prisma } from './db'

interface AuditInput {
  actorId?: string | null
  action: string
  target: string
  targetId?: string | null
  detail?: unknown
}

/** 写审计日志；失败不阻断主流程 */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        target: input.target,
        targetId: input.targetId ?? null,
        detail: (input.detail ?? null) as never,
      },
    })
  } catch (error) {
    console.error('[audit] 写入失败', error)
  }
}
