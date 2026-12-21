import PDFDocument from "pdfkit";
import type { detail } from "./quotation.service.js";
type Quote = Awaited<ReturnType<typeof detail>>;
export async function pdf(q: Quote) {
  const doc = new PDFDocument({ size: "A4", margin: 40, bufferPages: true });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc
      .on("data", (chunk) => chunks.push(chunk))
      .on("error", reject)
      .on("end", () => resolve(Buffer.concat(chunks)));
  });
  const navy = "#163552",
    accent = "#08776D";
  const company = q.company;
  const date = (d: Date) => d.toISOString().slice(0, 10);
  const join = (values: unknown[]) => values.filter(Boolean).join("  |  ");
  const title = (s: string) =>
    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(accent)
      .text(s, 40, doc.y)
      .moveDown(0.35);
  const body = (s: string) =>
    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor(navy)
      .text(s, 40, doc.y, { width: 514, lineGap: 2 })
      .moveDown(0.55);
  const logo = company.quotationLogoUrl;
  if (logo && /^data:image\/(png|jpeg);base64,/.test(logo)) {
    try {
      doc.image(Buffer.from(logo.split(",")[1], "base64"), 470, 39, {
        fit: [80, 55],
      });
    } catch {
      /* optional logo */
    }
  }
  doc
    .fillColor(navy)
    .fontSize(23)
    .font("Helvetica-Bold")
    .text("QUOTATION")
    .moveDown(0.4);
  title(company.name);
  body(
    join([
      company.address,
      company.ownerPhone,
      company.ownerEmail,
      company.gstin && "GSTIN " + company.gstin,
    ]),
  );
  title(
    q.quotationNo +
      "    /    " +
      date(q.quotationDate) +
      (q.validUntil ? "    /    Valid through " + date(q.validUntil) : ""),
  );
  body(
    join([
      q.customer.name,
      q.customer.address,
      q.customer.phone,
      q.customer.email,
      q.project?.name,
    ]),
  );
  const xs = [40, 237, 279, 347, 416, 478],
    widths = [193, 38, 64, 65, 59, 77];
  function row(values: string[], y: number, header = false) {
    doc
      .font(header ? "Helvetica-Bold" : "Helvetica")
      .fontSize(9)
      .fillColor(header ? "white" : navy);
    values.forEach((v, j) =>
      doc.text(v, xs[j], y, { width: widths[j], align: j ? "right" : "left" }),
    );
  }
  function heading() {
    const y = doc.y;
    doc.rect(36, y, 523, 22).fill(navy);
    row(
      [
        "Item / dimensions (mm)",
        "Qty",
        "Billable",
        "Rate",
        "GST",
        "Total (INR)",
      ],
      y + 6,
      true,
    );
    doc.y = y + 29;
  }
  if (doc.y > 680) doc.addPage();
  heading();
  for (const i of q.items) {
    const dims = ["width", "height", "depth", "length"].flatMap((k) => {
      const v = i[k as "width"];
      return v ? [k + " " + v] : [];
    });
    const description = [
      i.name,
      i.description,
      dims.join(", "),
      "Measure " + i.measurement + " " + i.unit,
      "Discount " +
        i.discountAmount.toFixed(2) +
        " + " +
        i.allocatedDiscount.toFixed(2) +
        " allocated",
      "Taxable " +
        i.taxableAmount.toFixed(2) +
        " / GST " +
        i.taxAmount.toFixed(2),
    ]
      .filter(Boolean)
      .join("\n");
    doc.font("Helvetica").fontSize(9);
    let rest = description,
      first = true;
    while (rest) {
      if (doc.y > 695) {
        doc.addPage();
        heading();
      }
      let size = Math.min(900, rest.length);
      while (
        doc.heightOfString(rest.slice(0, size), { width: 193 }) >
        750 - doc.y
      )
        size = Math.floor(size * 0.8);
      const part = rest.slice(0, size),
        y = doc.y;
      const values = first
        ? [
            part,
            String(i.quantity),
            i.billableQuantity + " " + i.unit,
            i.unitPrice.toFixed(2),
            i.taxRate + "%",
            i.totalAmount.toFixed(2),
          ]
        : [part];
      const height = Math.max(
        ...values.map((v, j) => doc.heightOfString(v, { width: widths[j] })),
      );
      row(values, y);
      doc.y = y + height + 12;
      doc.x = 40;
      doc
        .moveTo(40, doc.y - 6)
        .lineTo(555, doc.y - 6)
        .strokeColor("#D7E3EA")
        .stroke();
      rest = rest.slice(size);
      first = false;
    }
  }
  if (doc.y > 645) doc.addPage();
  body(
    "Subtotal " +
      q.subtotal.toFixed(2) +
      "    Item discounts " +
      q.items
        .reduce((s, i) => s.plus(i.discountAmount), q.subtotal.mul(0))
        .toFixed(2) +
      "    Additional discount " +
      q.discountAmount.toFixed(2),
  );
  body(
    "Taxable " +
      q.taxableAmount.toFixed(2) +
      "    CGST " +
      q.cgstAmount.toFixed(2) +
      "    SGST " +
      q.sgstAmount.toFixed(2) +
      "    IGST " +
      q.igstAmount.toFixed(2),
  );
  title("Grand total     INR " + q.totalAmount.toFixed(2));
  if (q.notes) {
    title("Notes");
    body(q.notes);
  }
  if (q.termsAndConditions) {
    title("Terms and conditions");
    body(q.termsAndConditions);
  }
  if (doc.y > 720) doc.addPage();
  doc.moveDown(2);
  body("Authorized signature   __________________________");
  const count = doc.bufferedPageRange().count;
  for (let n = 0; n < count; n++) {
    doc.switchToPage(n);
    doc.page.margins.bottom = 0;
    doc
      .fontSize(8)
      .fillColor(navy)
      .text(
        "QUOTATION    /    " +
          q.quotationNo +
          "                                      " +
          (n + 1) +
          " / " +
          count,
        40,
        814,
        { lineBreak: false },
      );
  }
  doc.end();
  return result;
}
