import { prisma } from "../src/config/prisma.js";
import { hashPassword } from "../src/modules/auth/auth.service.js";

const applyChanges = process.argv.includes("--apply");
const users = await prisma.user.findMany({
  select: { id: true, passwordHash: true },
});

const legacyUsers = users.filter(
  (user) => !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/i.test(user.passwordHash),
);

try {
  if (!applyChanges) {
    console.log(`Found ${legacyUsers.length} password records requiring hashing.`);
    console.log("Run with --apply after taking a database backup to update them.");
  } else {
    for (const user of legacyUsers) {
      const newHash = await hashPassword(user.passwordHash);
      await prisma.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: newHash },
      });
    }
    console.log(`Hashed ${legacyUsers.length} legacy password records.`);
  }
} finally {
  await prisma.$disconnect();
}
