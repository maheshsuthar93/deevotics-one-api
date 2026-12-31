import { authorizeModule } from "../src/middleware/authorization.js";
import assert from "node:assert/strict";
import { prisma as db } from "../src/config/prisma.js";
import {
  change,
  detail,
  list,
} from "../src/modules/quotation/quotation.service.js";
import { pdf } from "../src/modules/quotation/quotation.pdf.js";
import { createOrder } from "../src/modules/order/order.service.js";
const url = new URL(process.env.DATABASE_URL!);
assert(["localhost", "127.0.0.1"].includes(url.hostname));
const ids: string[] = [];
try {
  for (let n = 0; n < 2; n++)
    ids.push(
      (
        await db.company.create({
          data: { name: "Quotation fixture " + crypto.randomUUID() },
        })
      ).id,
    );
  const [companyId, other] = ids;
  const user = await db.user.create({
    data: {
      companyId,
      name: "Test",
      role: "ADMIN",
      email: crypto.randomUUID() + "@example.invalid",
      passwordHash: "disabled",
    },
  });
  const customerId = (
    await db.customer.create({ data: { companyId, name: "Test" } })
  ).id;
  const factoryId = (
    await db.factory.create({ data: { companyId, name: "Test" } })
  ).id;
  const projectId = (
    await db.project.create({ data: { companyId, customerId, name: "Test" } })
  ).id;
  const line = {
    name: "Wardrobe",
    description: "Oak",
    quantity: 2,
    measurement: 40,
    unitPrice: 1800,
    taxRate: 5,
    unit: "SQFT",
  };
  const body = {
    customerId,
    quotationDate: "2026-01-01",
    items: [line, { ...line, unit: "SET" }],
  };
  const call = async (action: string, id?: string, data: unknown = body) =>
    (await change(companyId, user.id, action, data, id)) as Awaited<
      ReturnType<typeof detail>
    >;
  const guard = authorizeModule("quotations");
  for (const [role, method, expected] of [
    ["SALES", "GET", 200],
    ["MANAGER", "GET", 200],
    ["ADMIN", "GET", 200],
    ["OPERATOR", "GET", 403],
    ["SALES", "DELETE", 403],
    ["MANAGER", "DELETE", 403],
  ] as const) {
    let status = 0;
    const response = {
      locals: {companyAccess:{valid:true,features:{quotations:true}}, authUser: { companyId, role } },
      status(n: number) {
        status = n;
        return this;
      },
      json() {},
    };
    await guard(
      { method, originalUrl: "/api/quotations" } as Parameters<typeof guard>[0],
      response as unknown as Parameters<typeof guard>[1],
      () => {
        status = 200;
      },
    );
    assert.equal(status, expected);
  }
  const invalid = await call("create", undefined, {
    ...body,
    items: [{ ...line, quantity: "1.25" }],
  });
  await call("send", invalid.id);
  await call("approve", invalid.id);
  await assert.rejects(call("convert-to-order", invalid.id, { factoryId }));
  assert.equal((await detail(companyId, invalid.id)).status, "APPROVED");
  await call("cancel", invalid.id);
  const fresh = await call("duplicate", invalid.id);
  await call("delete", fresh.id);
  const q = await call("create");
  assert.equal(q.projectId, null);
  await assert.rejects(detail(other, q.id));
  await assert.rejects(change(other, user.id, "create", body));
  await assert.rejects(call("approve", q.id));
  await call("edit", q.id);
  await call("send", q.id);
  await assert.rejects(call("edit", q.id));
  const copy = await call("duplicate", q.id);
  assert.notEqual(copy.quotationNo, q.quotationNo);
  await call("send", copy.id);
  await call("reject", copy.id);
  await call("approve", q.id);
  const results = await Promise.allSettled(
    [1, 2].map(() => call("convert-to-order", q.id, { factoryId })),
  );
  assert.equal(
    results.filter((r) => r.status === "fulfilled").length,
    1,
    JSON.stringify(results),
  );
  const order = await db.order.findUniqueOrThrow({
    where: { quotationId: q.id },
  });
  const items = await db.orderItem.findMany({ where: { orderId: order.id } });
  assert.equal(items.length, 2);
  assert.equal(items[0].quantity, 2);
  const many = await call("create", undefined, {
    ...body,
    projectId,
    items: Array(50).fill(line),
  });
  const branding = { primaryColor: "#663399", secondaryColor: "#CC6600" };
  await db.company.update({ where: { id: companyId }, data: branding });
  const branded = await detail(companyId, many.id);
  assert.equal(branded.company.primaryColor, branding.primaryColor);
  assert.equal(branded.company.secondaryColor, branding.secondaryColor);
  const bytes = await pdf(branded);
  assert((bytes.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length > 1);
  await call("send", many.id);
  await db.quotation.update({
    where: { id: many.id },
    data: { validUntil: new Date("2026-01-02") },
  });
  await assert.rejects(call("approve", many.id));
  assert.equal((await detail(companyId, many.id)).status, "EXPIRED");
  assert.equal((await list(companyId, { search: "Test" })).rows.length, 4);
  assert.equal(
    (await createOrder({ factoryId, projectId, customerId }, companyId))
      .quotationId,
    null,
  );
  console.log("Quotation integration passed");
} finally {
  const companyId = { in: ids };
  await db.orderItem.deleteMany({ where: { order: { companyId } } });
  await db.order.deleteMany({ where: { companyId } });
  await db.quotation.deleteMany({ where: { companyId } });
  await db.project.deleteMany({ where: { companyId } });
  await db.factory.deleteMany({ where: { companyId } });
  await db.customer.deleteMany({ where: { companyId } });
  await db.user.deleteMany({ where: { companyId } });
  await db.company.deleteMany({ where: { id: companyId } });
  await db.$disconnect();
}
