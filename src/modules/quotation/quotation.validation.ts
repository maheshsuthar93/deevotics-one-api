import { z } from "zod";
import {
  QuotationStatus,
  QuotationUnit,
  QuotationDiscountType,
  Prisma,
} from "../../generated/client.js";
const D = Prisma.Decimal;
const decimal = (scale = 2, field = "Amount") =>
  z
    .union([z.string(), z.number()], { error: `${field} is required` })
    .transform(String)
    .pipe(
      z
        .string()
        .regex(
          new RegExp("^\\d{1,9}(?:\\.\\d{1," + scale + "})?$"),
          "Invalid non-negative decimal",
        ),
    )
    .transform((v) => new D(v));
const positive = (scale = 3) =>
  decimal(scale).refine((v) => v.gt(0), "Must be positive");
const discount = {
  discountType: z.nativeEnum(QuotationDiscountType).default("NONE"),
  discountValue: decimal()
    .optional()
    .transform((v) => v ?? new D(0)),
};
const dimension = positive()
  .nullish()
  .transform((v) => v ?? null);
const note = z
  .string()
  .trim()
  .max(4000)
  .nullish()
  .transform((v) => v ?? null);
const date = z
  .string()
  .date()
  .transform((v) => new Date(v));
export const id = z.string().uuid();
export const conversion = z.object({ factoryId: id });
export const draft = z
  .object({
    ...discount,
    customerId: id,
    projectId: id.nullish().transform((v) => v ?? null),
    quotationDate: date,
    validUntil: date.nullish().transform((v) => v ?? null),
    notes: note,
    termsAndConditions: note,
    interstate: z.boolean().default(false),
    items: z
      .array(
        z.object({
          ...discount,
          name: z.string({ error: "Item name is required" }).trim().min(1, "Item name is required").max(200),
          description: note,
          unit: z.nativeEnum(QuotationUnit),
          width: dimension,
          height: dimension,
          depth: dimension,
          length: dimension,
          quantity: positive(),
          measurement: positive(8).nullish(),
          unitPrice: decimal(2, "Unit price"),
          taxRate: decimal(2, "GST rate").refine((v) => v.lte(100), "Invalid GST rate"),
        }),
      )
      .min(1)
      .max(250),
  })
  .refine(
    (q) => !q.validUntil || q.validUntil >= q.quotationDate,
    "Validity ends before quotation date",
  );
export const filters = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  customerId: id.optional(),
  projectId: id.optional(),
  status: z.nativeEnum(QuotationStatus).optional(),
  search: z.string().trim().max(150).optional(),
  from: date.optional(),
  to: date.optional(),
  sort: z
    .enum(["quotationDate", "quotationNo", "totalAmount", "createdAt"])
    .default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
});
