import { Prisma } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";

/** Retry PostgreSQL serialization conflicts; callbacks must contain DB work only. */
export async function runSerializable<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      const retryable = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
      if (!retryable || attempt >= maxAttempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 15 * 2 ** (attempt - 1)));
    }
  }
}
