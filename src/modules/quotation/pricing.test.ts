import test from "node:test";
import assert from "node:assert/strict";
import { draft } from "./quotation.validation.js";
import { price } from "./pricing.js";
const line = {
  name: "Cabinet",
  unit: "PCS",
  quantity: 2,
  unitPrice: 1800,
  taxRate: 0,
};
const base = {
  quotationDate: "2026-12-01",
  customerId: "01234567-0123-4123-8123-012345678901",
};
const calculate = (items: unknown[], extra = {}) =>
  price(draft.parse({ ...base, items, ...extra }));
test("physical counts, manual and dimensional units", () => {
  const q = calculate(
    ["PCS", "SET", "SQFT", "SQM", "RFT", "METER", "LUMPSUM", "SQFT"].map(
      (unit, index) => ({
        ...line,
        unit,
        width: 3048,
        height: 3048,
        length: 304.8,
        ...(index === 7 ? { measurement: 40 } : {}),
      }),
    ),
  );
  assert.deepEqual(
    q.items.map((i) => i.billableQuantity.toString()),
    ["2", "2", "200", "18.580608", "2", "0.6096", "1", "80"],
  );
  assert.equal(q.items[7].subtotal.toString(), "144000");
  assert.equal(q.taxAmount.toString(), "0");
});
test("discount allocation and mixed GST reconcile", () => {
  for (const interstate of [true, false]) {
    const q = calculate(
      [
        { ...line, discountType: "PERCENTAGE", discountValue: 10, taxRate: 12 },
        { ...line, taxRate: 5, discountType: "FIXED", discountValue: 1 },
        ...Array(6).fill({ ...line, quantity: 1, unitPrice: 0.01 }),
      ],
      { discountType: "FIXED", discountValue: 342.12, interstate },
    );
    assert.equal(q.taxableAmount.toString(), "6496.94");
    assert(
      q.items.reduce((v, i) => v.minus(i.totalAmount), q.totalAmount).isZero(),
    );
    assert(q.cgstAmount.plus(q.sgstAmount).plus(q.igstAmount).eq(q.taxAmount));
    assert.equal(q.igstAmount.isZero(), !interstate);
  }
});
test("invalid amounts and dimensions fail", () => {
  for (const change of [
    { unitPrice: -1 },
    { quantity: 0 },
    { taxRate: 101 },
    { discountType: "FIXED", discountValue: 3601 },
    { unit: "RFT" },
  ])
    assert.throws(() => calculate([{ ...line, ...change }]));
});

test("incomplete preview identifies missing fields without treating an empty price as zero", () => {
  const result = draft.safeParse({
    ...base,
    projectId: null,
    validUntil: null,
    items: [{ ...line, name: null, unitPrice: null }],
  });
  assert.equal(result.success, false);
  assert.deepEqual(result.error.issues.map(issue => issue.message), [
    "Item name is required",
    "Unit price is required",
  ]);
  assert(calculate([{ ...line, unitPrice: "0" }]).totalAmount.isZero());
});
