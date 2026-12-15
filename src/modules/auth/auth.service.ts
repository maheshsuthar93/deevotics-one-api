import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { UserStatus } from "../../generated/browser.js";

import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const TOKEN_LIFETIME_SECONDS = 60 * 60 * 24;

export type AuthenticatedUser = {
  id: string;
  role: string;
  companyId: string;
};

export class AuthError extends Error {
  constructor(message: string, public readonly statusCode: number) {
    super(message);
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  return `scrypt:${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string) {
  const [algorithm, salt, expectedHex] = storedHash.split(":");
  if (algorithm !== "scrypt" || !salt || !expectedHex || !/^[a-f0-9]+$/i.test(expectedHex)) {
    return false;
  }

  const expected = Buffer.from(expectedHex, "hex");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function signToken(secret: string, claims: object) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode(claims);
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac("sha256", secret).update(unsignedToken).digest("base64url");
  return `${unsignedToken}.${signature}`;
}

export function verifyToken(token: string, secret: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, signature] = parts;
  if (!/^[A-Za-z0-9_-]{43}$/.test(signature)) return null;
  const unsignedToken = `${encodedHeader}.${encodedPayload}`;
  const expectedSignature = createHmac("sha256", secret)
    .update(unsignedToken)
    .digest();

  let suppliedSignature: Buffer;
  try {
    suppliedSignature = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (
    suppliedSignature.toString("base64url") !== signature ||
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)
  ) return null;

  try {
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (
      header.alg !== "HS256" ||
      typeof payload.sub !== "string" ||
      typeof payload.role !== "string" ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) return null;

    return payload;
  } catch {
    return null;
  }
}

export function verifyAccessToken(token: string): AuthenticatedUser | null {
  const p = verifyToken(token, env.JWT_SECRET);
  if (!p || typeof p.companyId !== "string" || !p.companyId ||
      typeof p.sub !== "string" || typeof p.role !== "string") return null;
  return { id: p.sub, role: p.role, companyId: p.companyId };
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { company: { select: { isActive: true } } },
  });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new AuthError("Invalid email or password", 401);
  }
  if (user.status !== UserStatus.ACTIVE) {
    throw new AuthError("Account is not active", 403);
  }
  if (!user.company.isActive) {
    throw new AuthError("Company is inactive", 403);
  }

  const iat = Math.floor(Date.now() / 1000);
  return {
    accessToken: signToken(env.JWT_SECRET, {
      sub: user.id, role: user.role, companyId: user.companyId, iat, exp: iat + TOKEN_LIFETIME_SECONDS,
    }),
    tokenType: "Bearer",
    expiresIn: TOKEN_LIFETIME_SECONDS,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      companyId: user.companyId,
    },
  };
}
