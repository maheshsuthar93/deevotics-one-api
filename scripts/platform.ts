import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { prisma } from "../src/config/prisma.js";
import { hashPassword } from "../src/modules/auth/auth.service.js";
import { platformAccountSchema } from "../src/modules/auth/auth.validation.js";

async function main() {
  const command = process.argv[2];
  if (!process.stdin.isTTY || !process.stdout.isTTY || !["create", "reset"].includes(command)) {
    throw new Error("Interactive terminal required");
  }
  let hidden = false;
  const output = new Writable({
    write(chunk, _, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  rl.on("SIGINT", () => { rl.close(); process.exit(130); });
  try {
    const fields = platformAccountSchema.shape;
    const email = fields.email.parse(await rl.question("Email: "));
    const name = command === "create" ? fields.name.parse(await rl.question("Name: ")) : undefined;
    hidden = true;
    process.stdout.write("New password (12–100 characters): ");
    const password = fields.password.parse(await rl.question(""));
    process.stdout.write("\nConfirm password: ");
    if (password !== await rl.question("")) throw new Error();
    const passwordHash = await hashPassword(password);
    const select = { id: true };
    const user = name
      ? await prisma.platformUser.create({ data: { email, name, passwordHash }, select })
      : await prisma.platformUser.update({ where: { email }, data: { passwordHash, sessionVersion: { increment: 1 } }, select });
    console.info("\nPlatform account", command, "successful", user.id);
  } finally {
    rl.close();
  }
}
main().catch(() => {
  console.error("\nAccount operation failed. Check the terminal, account email, database and matching password requirements.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
