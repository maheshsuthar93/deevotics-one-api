import { calculateInvoiceTax } from "../subscription/subscription.pricing.js";
import { Prisma } from "../../generated/client.js";
import type { z } from "zod";
import type { draft } from "./quotation.validation.js";
const D = Prisma.Decimal.clone({ precision: 48 });
type Amount = Prisma.Decimal;
type Draft = z.infer<typeof draft>;
const money = (n: Amount) => {
  if (n.gte("10000000000000000")) throw Error("Quotation amount too large");
  return n.toDP(2);
};
function discount(
  base: Amount,
  {
    discountType: type,
    discountValue: v,
  }: Pick<Draft, "discountType" | "discountValue">,
) {
  if (
    (type === "NONE" && !v.isZero()) ||
    (type === "FIXED" && v.gt(base)) ||
    (type === "PERCENTAGE" && v.gt(100))
  )
    throw Error("Invalid discount");
  return type === "PERCENTAGE" ? money(base.mul(v).div(100)) : new D(v);
}
export function price({ items, ...q }: Draft) {
  const lines = items.map(({ measurement: input, ...i }, sortOrder) => {
    const area = ["SQFT", "SQM"].includes(i.unit),
      running = ["RFT", "METER"].includes(i.unit);
    const manual = (area || running) && !!input;
    const length = i.length ?? i.width;
    const measurement = manual
      ? new D(input!)
      : area && i.width && i.height
        ? new D(i.width)
            .mul(i.height)
            .div(i.unit === "SQFT" ? "92903.04" : 1000000)
            .toDP(8)
        : running && length
          ? new D(length).div(i.unit === "RFT" ? "304.8" : 1000).toDP(8)
          : new D(area || running ? 0 : 1);
    const billableQuantity =
      i.unit === "LUMPSUM" ? new D(1) : measurement.mul(i.quantity).toDP(8);
    if (
      !billableQuantity.gt(0) ||
      measurement.gte("1e14") ||
      billableQuantity.gte("1e16")
    )
      throw Error("Enter valid dimensions or measurement");
    const subtotal = money(billableQuantity.mul(i.unitPrice));
    return {
      ...i,
      sortOrder,
      manual,
      measurement,
      billableQuantity,
      subtotal,
      discountAmount: discount(subtotal, i),
    };
  });
  const subtotal = money(lines.reduce((s, i) => s.plus(i.subtotal), new D(0)));
  const itemDiscounts = lines.reduce(
    (s, i) => s.plus(i.discountAmount),
    new D(0),
  );
  const net = subtotal.minus(itemDiscounts),
    discountAmount = discount(net, q);
  let cumulative = new D(0),
    allocated = new D(0);
  // Round cumulative shares so even penny discounts reconcile without a negative final line.
  const priced = lines.map((i) => {
    const base = i.subtotal.minus(i.discountAmount);
    cumulative = cumulative.plus(base);
    const target = net.isZero()
      ? new D(0)
      : money(cumulative.mul(discountAmount).div(net));
    const allocatedDiscount = target.minus(allocated);
    allocated = target;
    const {
      taxableAmount,
      totalTaxAmount: taxAmount,
      igstAmount,
      cgstAmount,
      sgstAmount,
      totalAmount,
    } = calculateInvoiceTax({
      subtotal: base,
      discountAmount: allocatedDiscount,
      gstRatePercent: i.taxRate,
      supply: q.interstate ? "INTER_STATE" : "INTRA_STATE",
    });
    return {
      ...i,
      allocatedDiscount,
      taxableAmount,
      taxAmount,
      igstAmount,
      cgstAmount,
      sgstAmount,
      totalAmount: money(totalAmount),
    };
  });
  const sum = (key: "taxAmount" | "cgstAmount" | "sgstAmount" | "igstAmount") =>
    priced.reduce((s, i) => s.plus(i[key]), new D(0));
  const taxableAmount = net.minus(discountAmount),
    taxAmount = sum("taxAmount");
  return {
    ...q,
    items: priced,
    subtotal,
    itemDiscounts,
    discountAmount,
    taxableAmount,
    taxAmount,
    totalAmount: money(taxableAmount.plus(taxAmount)),
    igstAmount: sum("igstAmount"),
    cgstAmount: sum("cgstAmount"),
    sgstAmount: sum("sgstAmount"),
  };
}
