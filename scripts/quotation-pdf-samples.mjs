// Run with node --import tsx scripts/quotation-pdf-samples.mjs <output-directory>
import sharp from "sharp";
import { inflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { draft } from "../src/modules/quotation/quotation.validation.ts";
import { price } from "../src/modules/quotation/pricing.ts";
import { pdf } from "../src/modules/quotation/quotation.pdf.ts";
import {
  inr,
  amountInWords,
} from "../src/modules/quotation/quotation.format.ts";
import assert from "node:assert/strict";
const dir = process.argv[2];
if (!dir) throw Error("Supply a sample output directory");
await mkdir(dir, { recursive: true });
const logo =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAIAAAD/gAIDAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAAz0lEQVR4nO3QwQmAMBBEUauwEYsQK7YJyxHEmx0EiciQ5MG/786b5mXTy6b4Bw0FCxaseLBgwYoHCxaseLBgwYoHC1YfWOd9FYpzwIIFK84BCxasOAcsWLDiHLBgwYpz9IC1HnshWLBgwYIFC1YDWHWzYcGCBQsWLFiwYMGCBQvWZ6y6W7BgwYIFCxYsWLBgwYIFCxYsWLBgwYIFCxYsWLBgwYIFCxYsWLBgwYIFCxas4bEGDBYsWPFgwYIVDxYsWPFgwYIVDxYsWPFgwfqnB+IUIicgWJ0lAAAAAElFTkSuQmCC";
const company = {
  name: "Alder & Form",
  address: "14 Mill Road, Indiranagar, Bengaluru 560038",
  ownerPhone: "+91 80000 00000",
  ownerEmail: "studio@alderform.example",
  gstin: "29ABCDE1234F1Z5",
  quotationLogoUrl: logo,
};
const customer = {
  name: "Larkspur Studio",
  address: "32 Park Avenue, Bengaluru 560001",
  email: "projects@larkspur.example",
  phone: "+91 90000 00000",
};
const line = {
  name: "Oak credenza",
  description:
    "Natural oak veneer with soft-close drawers and satin brass pulls.",
  width: 1800,
  height: 780,
  depth: 450,
  unit: "PCS",
  quantity: 1,
  unitPrice: 36500,
  taxRate: 12,
  discountType: "PERCENTAGE",
  discountValue: 5,
};
const panel = {
  name: "Fluted wall panels",
  description:
    "Clear matte finish on walnut veneer. Includes concealed mounting rails.",
  width: 1524,
  height: 2438.4,
  unit: "SQFT",
  quantity: 2,
  unitPrice: 850,
  taxRate: 12,
};
const trim = {
  name: "Solid oak edge trim",
  description: "Rounded profile, sealed and finished to match the credenza.",
  unit: "RFT",
  length: 3048,
  quantity: 2,
  unitPrice: 375,
  taxRate: 5,
};
const installation = {
  name: "Site installation",
  description: "Assembly and final alignment.",
  unit: "LUMPSUM",
  quantity: 1,
  unitPrice: 6500,
  taxRate: 0,
};
const items = [line, panel, trim, installation];
const base = {
  quotationDate: "2026-12-21",
  validUntil: "2027-01-20",
  customerId: "01234567-0123-4123-8123-012345678901",
};
const manifest = {};
async function render(
  name,
  items,
  fields = {},
  issuer = company,
  buyer = customer,
  project = { name: "Reception and lounge" },
) {
  const data = price(draft.parse({ ...base, items, ...fields }));
  const q = {
    ...data,
    company: issuer,
    customer: buyer,
    project,
    quotationNo: "QT-2026-0148",
  };
  const buffer = await pdf(q);
  const pages = (buffer.toString("latin1").match(/\/Type \/Page\b/g) ?? [])
    .length;
  assert(pages > 0);
  if (name === "single" || name === "quotation-sample") assert.equal(pages, 1);
  if (name === "single")
    assert.equal(amountInWords(q.totalAmount), "Twelve Thousand Rupees Only.");
  if (name === "quotation-sample")
    assert.equal(inr(q.totalAmount), "₹1,26,598.97");
  if (name === "many") assert(pages > 2);
  console.log(name, pages, inr(q.totalAmount));
  const totals = {
    Subtotal: q.subtotal,
    "Taxable Amount": q.taxableAmount,
    "Grand Total": q.totalAmount,
  };
  for (const [k, v] of Object.entries({
    "Item Discount": q.itemDiscounts,
    "Additional Discount": q.discountAmount,
    CGST: q.cgstAmount,
    SGST: q.sgstAmount,
    IGST: q.igstAmount,
  }))
    if (v.gt(0)) totals[k] = v;
  manifest[name] = {
    pages,
    totals: Object.fromEntries(
      Object.entries(totals).map(([k, v]) => [k, inr(v)]),
    ),
    words: amountInWords(q.totalAmount),
    items: q.items.map((i) => [
      i.unit,
      inr(i.unitPrice),
      inr(i.totalAmount),
      inr(i.taxAmount),
      inr(i.discountAmount),
    ]),
  };
  await writeFile(join(dir, name + ".pdf"), buffer);
  return buffer;
}
await render("quotation-sample", items, {
  discountType: "FIXED",
  discountValue: 2500,
  termsAndConditions:
    "Prices include local delivery. Production begins once the final drawings and finish samples are approved.",
  notes:
    "Please refer to the walnut and oak samples supplied with the design drawings.",
});
await render(
  "single",
  [{ ...installation, unitPrice: 12000 }],
  { validUntil: null },
  { name: "Example Workshop" },
  { name: "Sample Buyer" },
  null,
);
await render(
  "many",
  Array.from({ length: 59 }, (_, i) => ({
    ...items[i % 4],
    name: "Unit " + (i + 1) + " · " + items[i % 4].name,
  })),
  { interstate: true, discountType: "PERCENTAGE", discountValue: 3 },
);
await render(
  "large",
  [
    {
      ...panel,
      unit: "SQM",
      measurement: 12345678,
      unitPrice: 99999999,
      taxRate: 5,
    },
    { ...trim, unit: "METER" },
    { ...installation, unit: "SET" },
  ],
  { interstate: true },
  { ...company, quotationLogoUrl: null },
);
await render(
  "long",
  [
    {
      ...line,
      description:
        "Detail and finish specifications for the cabinet. ".repeat(76) +
        "END-ITEM",
    },
  ],
  {
    termsAndConditions:
      "Confirm all measurements and finish samples in writing before production. ".repeat(
        52,
      ) + "END-TERMS",
    notes: "A".repeat(3950) + "END-NOTES",
  },
  { ...company, quotationLogoUrl: "data:image/png;base64,bad" },
);
// Compare PDFKit page drawing instructions, excluding timestamps and document IDs.
function pagesOf(buffer) {
  const source = buffer.toString("latin1");
  return [...source.matchAll(/\/Contents (\d+) 0 R/g)].map(([, id]) => {
    const start = source.indexOf("\n" + id + " 0 obj\n");
    assert(start >= 0);
    const offset = source.indexOf("stream\n", start) + 7;
    return inflateSync(buffer.subarray(offset)).toString("latin1");
  });
}
const primary = "#663399";
const secondary = "#CC6600";
const custom = { primaryColor: primary, secondaryColor: secondary };
const noLogo = { ...company, quotationLogoUrl: null };
const jpeg = await sharp(Buffer.from(logo.split(",")[1], "base64"))
  .jpeg()
  .toBuffer();
async function paddedLogo(width, height) {
  const bytes = await sharp({
    create: { width, height, channels: 4, background: "#17344A" },
  })
    .extend({
      top: 100,
      bottom: 100,
      left: 100,
      right: 100,
      background: "#00000000",
    })
    .png()
    .toBuffer();
  return {
    ...company,
    quotationLogoUrl: "data:image/png;base64," + bytes.toString("base64"),
  };
}
const variants = {
  "logo-wide": await paddedLogo(400, 100),
  "logo-tall": await paddedLogo(100, 200),
  "logo-jpeg": {
    ...company,
    quotationLogoUrl: "data:image/jpeg;base64," + jpeg.toString("base64"),
  },
  "logo-default": company,
  "logo-custom": { ...company, ...custom },
  "name-default": noLogo,
  "name-custom": { ...noLogo, ...custom },
  "invalid-logo": {
    ...company,
    ...custom,
    quotationLogoUrl: logo.slice(0, 90),
  },
  "inaccessible-logo": {
    ...company,
    quotationLogoUrl: "https://invalid.example/logo.png",
  },
  "empty-logo": { ...company, quotationLogoUrl: " " },
  "invalid-primary": {
    ...noLogo,
    primaryColor: "invalid",
    secondaryColor: secondary,
  },
  "invalid-secondary": {
    ...noLogo,
    primaryColor: primary,
    secondaryColor: "#zzzzzz",
  },
  "null-colors": { ...noLogo, primaryColor: null, secondaryColor: null },
  "long-name": {
    ...noLogo,
    ...custom,
    name: "Alder & Form Architectural Interiors, Furniture Manufacturing and Custom Woodworking Private Limited",
  },
};
const outputs = Object.fromEntries(
  await Promise.all(
    Object.entries(variants).map(async ([key, issuer]) => {
      const bytes = await render(key, items, {}, issuer);
      const pages = pagesOf(bytes);
      assert(pages.length > 0);
      assert.equal(pages[0].includes("/I1 Do"), key.startsWith("logo-"), key);
      return [key, pages.join("\n")];
    }),
  ),
);
function rgb(hex) {
  return (
    hex
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255)
      .join(" ") + " scn"
  );
}
function recolor(base, p, s) {
  assert(base.includes(rgb("#17344A")) && base.includes(rgb("#087D78")));
  return base
    .replaceAll(rgb("#17344A"), rgb(p))
    .replaceAll(rgb("#087D78"), rgb(s));
}
for (const kind of ["logo", "name"]) {
  assert.equal(
    outputs[kind + "-custom"],
    recolor(outputs[kind + "-default"], primary, secondary),
  );
}
assert.equal(
  outputs["invalid-primary"],
  recolor(outputs["name-default"], "#17344A", secondary),
);
assert.equal(
  outputs["invalid-secondary"],
  recolor(outputs["name-default"], primary, "#087D78"),
);
assert.equal(outputs["invalid-logo"], outputs["name-custom"]);
for (const key of ["empty-logo", "inaccessible-logo", "null-colors"])
  assert.equal(outputs[key], outputs["name-default"]);

await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest));

assert(outputs["logo-wide"].includes("140 0 0 -35 "));
assert(outputs["logo-tall"].includes("32 0 0 -64 "));
assert(outputs["logo-default"].includes("60 0 0 -60 "));
