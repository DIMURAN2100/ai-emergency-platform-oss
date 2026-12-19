import type { Role } from './session'

export const ROLE_LABELS: Record<Role, string> = {
  leader: '领导 / 指挥席',
  analyst: '态势分析员',
  duty: '值班员',
  expert: '研判专家',
  handler: '处置人员',
  enterprise: '企业联系人',
  admin: '系统管理员',
  auditor: '审计人员',
}

/** 可访问区段 */
export type Section = 'workbench' | 'situation' | 'intel' | 'tickets' | 'board' | 'report' | 'admin' | 'audit'

const ACCESS: Record<Role, Section[]> = {
  leader: ['workbench', 'situation', 'intel', 'tickets', 'board', 'report'],
  analyst: ['workbench', 'situation', 'intel', 'tickets', 'board', 'report'],
  duty: ['workbench', 'situation', 'intel', 'tickets', 'board', 'report'],
  expert: ['workbench', 'situation', 'intel', 'tickets', 'board', 'report'],
  handler: ['workbench', 'intel', 'tickets', 'board'],
  enterprise: ['workbench', 'tickets'],
  admin: ['workbench', 'situation', 'intel', 'tickets', 'board', 'report', 'admin', 'audit'],
  auditor: ['workbench', 'situation', 'intel', 'tickets', 'board', 'report', 'audit'],
}

export function canAccess(role: Role, section: Section): boolean {
  return ACCESS[role]?.includes(section) ?? false
}

/** 只读角色：可看不可改 */
export function isReadOnly(role: Role): boolean {
  return role === 'auditor' || role === 'leader'
}

/** 是否具备推进/办理类能力（仍须匹配节点主责或值班代办） */
export function canAdvanceTicket(role: Role): boolean {
  return !isReadOnly(role)
}

/** 值班/管理员可跨角色代办 */
export function canProxyTicket(role: Role): boolean {
  return role === 'admin' || role === 'duty'
}

/**
 * 是否可操作指定节点主责：
 * - 领导/审计只读
 * - admin/duty 可代办
 * - 其他角色须与 ownerRole 一致（含 enterprise / analyst）
 */
export function canOperateNode(role: Role, ownerRole: string | null | undefined): boolean {
  if (isReadOnly(role)) return false
  if (canProxyTicket(role)) return true
  if (!ownerRole) return canAdvanceTicket(role)
  return role === ownerRole
}

/** 可修改流程/表单配置（仅管理员） */
export function canConfigure(role: Role): boolean {
  return role === 'admin'
}

/** 可触发情报同步（本机 git pull + ingest） */
export function canTriggerIntelSync(role: Role): boolean {
  return role === 'admin' || role === 'duty'
}

/** 工单列表可见范围 */
export type TicketListScope = 'all' | 'enterprise'

export function ticketListScope(role: Role): TicketListScope {
  return role === 'enterprise' ? 'enterprise' : 'all'
}
