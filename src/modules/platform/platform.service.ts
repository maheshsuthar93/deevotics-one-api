import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { AuthError, hashPassword, signToken, verifyPassword, verifyToken } from "../auth/auth.service.js";

const duration = env.PLATFORM_JWT_EXPIRES_IN;
const expiresIn = parseInt(duration) * ({ s: 1, m: 60, h: 3600, d: 86400 }[duration.slice(-1)]!);
const iss = env.PLATFORM_JWT_ISSUER;
const aud = env.PLATFORM_JWT_AUDIENCE;
const profile = { id: true, email: true, name: true, role: true, lastLoginAt: true } as const;

export async function login(email: string, password: string) {
  const secret = env.PLATFORM_JWT_SECRET;
  if (!secret) throw new AuthError("Platform authentication is not configured", 503);
  const account = await prisma.platformUser.findUnique({ where: { email } });
  if (!account?.isActive || !(await verifyPassword(password, account.passwordHash))) {
    throw new AuthError("Invalid email or password", 401);
  }
  const user = await prisma.platformUser.update({
    where: { id: account.id, sessionVersion: account.sessionVersion, isActive: true },
    data: { lastLoginAt: new Date() }, select: profile,
  });
  const iat = Math.floor(Date.now() / 1000);
  const accessToken = signToken(secret, {
    sub: user.id, role: user.role, iss, aud, iat, exp: iat + expiresIn, version: account.sessionVersion,
  });
  return { user, accessToken, expiresIn, tokenType: "Bearer" };
}

export async function authenticateToken(token: string) {
  if (!env.PLATFORM_JWT_SECRET) return null;
  const p = verifyToken(token, env.PLATFORM_JWT_SECRET);
  if (!p || p.iss !== iss || p.aud !== aud || p.role !== "SUPER_ADMIN" ||
      typeof p.sub !== "string" || typeof p.version !== "number") return null;
  return prisma.platformUser.findUnique({
    where: { id: p.sub, role: p.role, isActive: true, sessionVersion: p.version },
    select: { ...profile, sessionVersion: true },
  });
}

export async function revokeSessions(id: string, sessionVersion: number,
  change?: { currentPassword: string; newPassword: string }) {
  const where = { id, sessionVersion, isActive: true };
  if (change) {
    const account = await prisma.platformUser.findUnique({ where });
    if (!account || !await verifyPassword(change.currentPassword, account.passwordHash)) {
      throw new AuthError("Current password is incorrect", 403);
    }
  }
  await prisma.platformUser.update({
    where, select: { id: true },
    data: {
      sessionVersion: { increment: 1 },
      ...(change && { passwordHash: await hashPassword(change.newPassword) }),
    },
  });
}
