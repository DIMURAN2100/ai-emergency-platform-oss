import { SignJWT, jwtVerify } from 'jose'

export const SESSION_COOKIE = 'aiser_session'
const SESSION_TTL = '12h'

export type Role =
  | 'leader'
  | 'analyst'
  | 'duty'
  | 'expert'
  | 'handler'
  | 'enterprise'
  | 'admin'
  | 'auditor'

export interface SessionUser {
  id: string
  username: string
  displayName: string
  role: Role
}

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET
  if (!secret) throw new Error('AUTH_SECRET 未配置')
  return new TextEncoder().encode(secret)
}

export async function signSession(user: SessionUser): Promise<string> {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(SESSION_TTL)
    .sign(secretKey())
}

export async function verifySession(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secretKey())
    if (!payload.id || !payload.role) return null
    return {
      id: String(payload.id),
      username: String(payload.username ?? ''),
      displayName: String(payload.displayName ?? ''),
      role: payload.role as Role,
    }
  } catch {
    return null
  }
}
