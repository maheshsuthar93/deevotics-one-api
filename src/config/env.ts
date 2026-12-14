import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_API_URL: z.string().url().optional(),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  PLATFORM_JWT_SECRET: z.string().min(32).optional(),
  PLATFORM_JWT_EXPIRES_IN: z.string().regex(/^[1-9][0-9]{0,4}[smhd]$/).default("15m"),
  PLATFORM_JWT_ISSUER: z.string().trim().min(1).default("smartindone-platform"),
  PLATFORM_JWT_AUDIENCE: z.string().trim().min(1).default("smartindone-platform-admin"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsedEnvironment = environmentSchema.safeParse(process.env);
if (!parsedEnvironment.success) {
  const details = parsedEnvironment.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = parsedEnvironment.data;
if (env.PLATFORM_JWT_SECRET === env.JWT_SECRET) throw new Error("Use independent JWT signing secrets");
