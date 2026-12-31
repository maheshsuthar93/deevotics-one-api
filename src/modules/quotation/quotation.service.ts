import { prisma } from "../../config/prisma.js";
import { Prisma, QuotationStatus } from "../../generated/client.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";
import { createOrder } from "../order/order.service.js";
import { createOrderItem } from "../order-item/order-item.service.js";
import { price } from "./pricing.js";
import { draft, filters, conversion } from "./quotation.validation.js";

const today = () =>
  new Date(new Date(Date.now() + 19800000).toISOString().slice(0, 10));
const include = {
  customer: true,
  project: true,
  company: {
    select: {
      name: true,
      ownerPhone: true,
      ownerEmail: true,
      address: true,
      gstin: true,
      quotationLogoUrl: true,
      primaryColor: true,
      secondaryColor: true,
    },
  },
  order: { select: { id: true, orderCode: true } },
  items: { orderBy: { sortOrder: "asc" } },
} as const;
async function expire(companyId: string) {
  await prisma.quotation.updateMany({
    where: { companyId, status: "SENT", validUntil: { lt: today() } },
    data: { status: "EXPIRED", expiredAt: new Date() },
  });
}
export async function options(companyId: string, orders: boolean) {
  const [customers, projects, factories] = await Promise.all([
    prisma.customer.findMany({
      where: { companyId },
      select: { name: true, id: true },
    }),
    prisma.project.findMany({
      where: { companyId },
      select: { name: true, id: true, customerId: true },
    }),
    !orders
      ? []
      : prisma.factory.findMany({
          where: { companyId, isActive: true },
          select: { name: true, id: true },
        }),
  ]);
  return { customers, projects, factories };
}
export async function list(companyId: string, query: unknown) {
  const { page, limit, sort, direction, from, to, search, ...rest } =
    filters.parse(query);
  await expire(companyId);
  const match = { contains: search, mode: "insensitive" as const };
  const where: Prisma.QuotationWhereInput = {
    companyId,
    ...rest,
    quotationDate: { gte: from, lte: to },
    ...(search
      ? {
          OR: [
            { quotationNo: match },
            { customer: { name: match } },
            { project: { name: match } },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.quotation.findMany({
      where,
      include: {
        customer: { select: { name: true } },
        project: { select: { name: true } },
      },
      orderBy: [{ [sort]: direction }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.quotation.count({ where }),
  ]);
  return {
    rows,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}
// Use the same stored totals for both the quotation detail response and its document.
export function withItemDiscounts<
  T extends Pick<
    Prisma.QuotationGetPayload<{}>,
    "subtotal" | "discountAmount" | "taxableAmount"
  >,
>(data: T) {
  return {
    ...data,
    itemDiscounts: data.subtotal
      .minus(data.discountAmount)
      .minus(data.taxableAmount),
  };
}

export async function detail(companyId: string, id: string) {
  await expire(companyId);
  return withItemDiscounts(
    await prisma.quotation.findFirstOrThrow({
      where: { companyId, id },
      include,
    }),
  );
}
const transitions = {
  send: [["DRAFT"], "SENT", "sentAt"],
  approve: [["SENT"], "APPROVED", "approvedAt"],
  reject: [["SENT"], "REJECTED", "rejectedAt"],
  cancel: [["DRAFT", "SENT", "APPROVED"], "CANCELLED", "cancelledAt"],
} as const;
export async function change(
  companyId: string,
  createdById: string,
  action: string,
  body: unknown,
  id?: string,
) {
  if (id) await expire(companyId);
  return prisma.$transaction(
    async (tx) => {
      const where = { id, companyId };
      if (id) {
        // Serialize edits, transitions and conversion on this company's quotation.
        const locked =
          (await tx.$queryRaw`SELECT id FROM "Quotation" WHERE id=${id} AND "companyId"=${companyId} FOR UPDATE`) as unknown[];
        if (!locked.length) throw Error("Quotation not found");
        const q = await tx.quotation.findFirstOrThrow({ where, include });
        if (action === "duplicate") {
          body = {
            ...q,
            quotationDate: today().toISOString().slice(0, 10),
            validUntil: null,
            items: q.items.map((i) => ({
              ...i,
              measurement: i.manual ? i.measurement : undefined,
            })),
          };
          body = JSON.parse(JSON.stringify(body));
          id = undefined;
        } else if (action === "convert-to-order") {
          if (q.status !== "APPROVED")
            throw Error("Only approved quotations can be converted");
          const { factoryId } = conversion.parse(body);
          if (
            !(await tx.factory.count({
              where: { id: factoryId, companyId, isActive: true },
            }))
          )
            throw Error("Select an active factory");
          if (
            q.items.some(
              (i) => !i.quantity.isInteger() || i.quantity.gt(2147483647),
            )
          )
            throw Error("Order quantities must be whole numbers");
          const order = await createOrder(
            {
              quotationId: id,
              customerId: q.customerId,
              projectId: q.projectId,
              factoryId,
              description: q.quotationNo,
            },
            companyId,
            tx,
          );
          for (const i of q.items)
            await createOrderItem(
              {
                orderId: order.id,
                name: i.name,
                description: i.description,
                quantity: i.quantity.toNumber(),
                overallWidth: i.width?.toNumber(),
                overallHeight: i.height?.toNumber(),
                overallDepth: i.depth?.toNumber(),
              },
              tx,
            );
          return tx.quotation.update({
            where: { id, companyId },
            data: { status: "CONVERTED", convertedAt: new Date() },
            include,
          });
        } else if (Object.hasOwn(transitions, action)) {
          const [allowed, status, stamp] =
            transitions[action as keyof typeof transitions];
          if (!(allowed as readonly QuotationStatus[]).includes(q.status))
            throw Error("Invalid quotation transition");
          if (
            (action === "send" || action === "approve") &&
            q.validUntil &&
            q.validUntil < today()
          )
            throw Error("Quotation expired");
          return tx.quotation.update({
            where: { id, companyId },
            data: { status, [stamp]: new Date() },
            include,
          });
        } else {
          if (q.status !== "DRAFT") throw Error("Only drafts can be changed");
          if (action === "delete")
            return tx.quotation.delete({ where: { id, companyId } });
        }
      }
      const priced = price(draft.parse(body));
      const { items, itemDiscounts, ...data } = priced;
      if (
        !(await tx.customer.count({
          where: { companyId, id: data.customerId },
        })) ||
        (data.projectId &&
          !(await tx.project.count({
            where: {
              id: data.projectId,
              companyId,
              customerId: data.customerId,
            },
          })))
      )
        throw Error("Invalid customer or project");
      if (action === "preview") return priced;
      if (id) {
        await tx.quotationItem.deleteMany({ where: { quotationId: id } });
        return tx.quotation.update({
          where: { id, companyId },
          data: { ...data, items: { create: items } },
          include,
        });
      }
      const sequence = await nextCompanyCodeSequence(
        tx,
        companyId,
        "quotation",
      );
      return tx.quotation.create({
        data: {
          ...data,
          items: { create: items },
          companyId,
          createdById,
          quotationNo: "QT-" + String(sequence).padStart(6, "0"),
        },
        include,
      });
    },
    { timeout: 15000 },
  );
}

export async function summary(companyId: string) {
  await expire(companyId);
  const where = { companyId };
  const groups = await prisma.quotation.groupBy({
    by: ["status"],
    where,
    _count: true,
    _sum: { totalAmount: true },
  });
  const [recent, customers, projects] = await prisma.$transaction([
    prisma.quotation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        quotationNo: true,
        totalAmount: true,
        customer: { select: { name: true } },
        status: true,
      },
    }),
    prisma.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { name: true },
    }),
    prisma.project.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { name: true },
    }),
  ]);
  return {
    counts: Object.fromEntries(groups.map((g) => [g.status, g._count])),
    total: groups.reduce((v, g) => v + g._count, 0),
    value: groups
      .reduce((v, g) => v.plus(g._sum.totalAmount ?? 0), new Prisma.Decimal(0))
      .toFixed(2),
    recent,
    customers,
    projects,
  };
}
