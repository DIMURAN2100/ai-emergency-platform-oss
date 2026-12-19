import { isReadOnly } from './rbac'
import type { Role } from './session'

/** 可看全部待办池的角色（领导只读可见） */
export const TODO_POOL_ROLES: Role[] = ['duty', 'admin', 'leader']

export function canSeeRolePool(userRole: string, nodeOwnerRole: string): boolean {
  if (TODO_POOL_ROLES.includes(userRole as Role)) return true
  return userRole === nodeOwnerRole
}

export function canAssignTickets(userRole: string): boolean {
  if (isReadOnly(userRole as Role)) return false
  return userRole === 'duty' || userRole === 'admin' || userRole === 'expert'
}
