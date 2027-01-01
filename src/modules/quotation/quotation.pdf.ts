import PDFDocument from "pdfkit";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { brandColor } from "../company/company.validation.js";
import type { detail } from "./quotation.service.js";
import { amountInWords, dateLabel, inr } from "./quotation.format.js";

type Quote = Awaited<ReturnType<typeof detail>>;
type Item = Quote["items"][number];
const colors = {
  navy: "#17344A",
  teal: "#087D78",
  light: "#F2F6F7",
  ink: "#1E293B",
  muted: "#64748B",
  line: "#E2E8F0",
  white: "#FFFFFF",
};
const margin = 38;
const fonts = fileURLToPath(
  new URL("../../../templates/fonts/", import.meta.url),
);
type Style = { size: number; color: keyof typeof colors; bold?: boolean };
const styles = {
  company: { size: 16, color: "navy", bold: true },
  title: { size: 22, color: "navy", bold: true },
  section: { size: 9, color: "teal", bold: true },
  strong: { size: 10, color: "navy", bold: true },
  body: { size: 9, color: "ink" },
  small: { size: 8, color: "muted" },
  item: { size: 9, color: "navy", bold: true },
  number: { size: 8.5, color: "ink" },
  header: { size: 8, color: "white", bold: true },
  total: { size: 13, color: "teal", bold: true },
} satisfies Record<string, Style>;
type Line = { text: string; style: Style; height: number };
const height = (rows: Line[]) => rows.reduce((n, r) => n + r.height, 0);
function dimensions(i: Item) {
  const parts = (
    [
      ["W", i.width],
      ["H", i.height],
      ["D", i.depth],
    ] as const
  ).filter(([, v]) => v != null);
  return [
    parts.length
      ? parts.map(([, v]) => v).join(" × ") +
        " mm (" +
        parts.map(([k]) => k).join(" × ") +
        ")"
      : null,
    i.length ? "Length " + i.length + " mm" : null,
  ]
    .filter(Boolean)
    .join("   ");
}

// PDFKit may decode PNGs asynchronously after image() returns. Validate the
// complete image first and remove transparent padding only for the PDF.
type Logo = { data: Buffer; ratio: number };
async function companyLogo(value: unknown): Promise<Logo | undefined> {
  if (typeof value !== "string" || value.length > 80000) return;
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
    value.trim(),
  );
  if (!match) return;
  const bytes = Buffer.from(match[2], "base64");
  const signature = Buffer.from(
    match[1] === "png" ? "89504e470d0a1a0a" : "ffd8ff",
    "hex",
  );
  if (!bytes.subarray(0, signature.length).equals(signature)) return;
  try {
    const image = sharp(bytes, { failOn: "warning" }).rotate();
    const { hasAlpha } = await image.metadata();
    if (hasAlpha) {
      image.trim({ background: "#00000000", threshold: 1 });
    }
    const { data, info } = await image
      .resize({
        width: 1200,
        height: 1200,
        fit: "inside",
        withoutEnlargement: true,
      })
      .png()
      .toBuffer({ resolveWithObject: true });
    return { data, ratio: info.width / info.height };
  } catch {
    return;
  }
}

class QuotationDocument {
  readonly palette: typeof colors;
  readonly doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true });
  readonly width = this.doc.page.width - margin * 2;
  readonly right = margin + this.width;
  readonly bottom = this.doc.page.height - margin - 38;
  y = margin;
  constructor(
    readonly quote: Quote,
    readonly logo?: Logo,
  ) {
    this.palette = {
      ...colors,
      navy: brandColor.parse(quote.company.primaryColor) ?? colors.navy,
      teal: brandColor.parse(quote.company.secondaryColor) ?? colors.teal,
    };
    this.doc.registerFont("Regular", fonts + "Inter-Regular.ttf");
    this.doc.registerFont("Bold", fonts + "Inter-Bold.ttf");
    this.doc.info.Title = "Quotation " + quote.quotationNo;
    this.doc.info.Author = quote.company.name;
  }
  font(style: Style) {
    return this.doc
      .font(style.bold ? "Bold" : "Regular")
      .fontSize(style.size)
      .fillColor(this.palette[style.color]);
  }
  // Each line is positioned explicitly. PDFKit never paginates a single cell independently.
  text(
    value: string,
    x: number,
    y: number,
    width: number,
    style: Style,
    right = false,
  ) {
    if (!value) return;
    const doc = this.font(style);
    const natural = doc.widthOfString(value);
    const scale = Math.min(1, width / natural);
    const options = { lineBreak: false, horizontalScaling: scale * 100 };
    doc.text(value, right ? x + width - natural * scale : x, y, options);
  }
  lines(
    value: string | null | undefined,
    width: number,
    style: Style = styles.body,
  ): Line[] {
    if (!value?.trim()) return [];
    const doc = this.font(style);
    const rows: Line[] = [];
    const push = (text: string) =>
      rows.push({ text, style, height: style.size * 1.45 });
    for (const paragraph of value.trim().split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (doc.widthOfString(next) <= width) {
          line = next;
          continue;
        }
        if (line) push(line);
        line = "";
        for (const char of word) {
          if (line && doc.widthOfString(line + char) > width) {
            push(line);
            line = "";
          }
          line += char;
        }
      }
      push(line);
    }
    return rows;
  }
  block(rows: Line[], x: number, y: number, width: number) {
    for (const r of rows) {
      this.text(r.text, x, y, width, r.style);
      y += r.height;
    }
  }
  rule(y: number, x = margin, w = this.width) {
    this.doc
      .moveTo(x, y)
      .lineTo(x + w, y)
      .lineWidth(0.65)
      .strokeColor(colors.line)
      .stroke();
  }
  page() {
    this.doc.addPage();
    this.text(this.quote.company.name, margin, margin, 305, styles.strong);
    this.text(
      "QUOTATION   /   " + this.quote.quotationNo,
      this.right - 200,
      margin,
      200,
      styles.section,
      true,
    );
    this.rule(margin + 22);
    this.y = margin + 36;
  }
  reserve(h: number) {
    if (this.y + h > this.bottom) this.page();
  }
  header() {
    const { company: c, quotationDate, validUntil, quotationNo } = this.quote;
    let x = margin;
    let issuerTop = this.y;
    const headerHeight = validUntil ? 79 : 64;
    if (this.logo) {
      try {
        const { data, ratio } = this.logo;
        const wide = ratio >= 1.5;
        const maxHeight = wide ? 52 : ratio < 1 ? 64 : 60;
        const maxWidth = wide ? 140 : ratio < 1 ? 52 : 60;
        const width = Math.min(maxWidth, maxHeight * ratio);
        const h = width / ratio;
        const top = wide ? this.y : this.y + (headerHeight - h) / 2;
        this.doc.image(data, x, top, { width });
        if (wide) issuerTop += h + 5;
        else x += width + 12;
      } catch {
        // Keep the original name block at the logo origin on embedding failure.
      }
    }
    const w = this.right - 188 - x;
    const issuer = [
      ...this.lines(c.name, w, styles.company),
      ...this.lines(c.address, w, styles.small),
      ...this.lines(
        [c.ownerPhone, c.ownerEmail].filter(Boolean).join("   ·   "),
        w,
        styles.small,
      ),
      ...this.lines(c.gstin ? "GSTIN  " + c.gstin : null, w, styles.small),
    ];
    this.block(issuer, x, issuerTop, w);
    const pair = (label: string, v: string, offset: number) => {
      this.text(label, this.right - 148, this.y + offset, 75, styles.small);
      this.text(v, this.right - 76, this.y + offset, 76, styles.number, true);
    };
    this.text("QUOTATION", this.right - 188, this.y, 188, styles.title, true);
    this.text(
      quotationNo,
      this.right - 188,
      this.y + 30,
      188,
      { ...styles.strong, color: "teal" },
      true,
    );
    pair("Quotation date", dateLabel(quotationDate), 52);
    if (validUntil) pair("Valid until", dateLabel(validUntil), 67);
    this.y = Math.max(issuerTop + height(issuer), this.y + headerHeight) + 12;
    this.rule(this.y);
    this.y += 15;
  }
  recipient() {
    const { customer: c, project } = this.quote;
    const leftWidth = project ? 295 : this.width - 28;
    const left = [
      ...this.lines("Prepared For", leftWidth, styles.section),
      ...this.lines(c.name, leftWidth, styles.strong),
      ...this.lines(c.contactName !== c.name ? c.contactName : null, leftWidth),
      ...this.lines(c.address, leftWidth, styles.small),
      ...this.lines(
        [c.phone || c.contactPhone, c.email || c.contactEmail]
          .filter(Boolean)
          .join("   ·   "),
        leftWidth,
        styles.small,
      ),
    ];
    const right = project
      ? [
          ...this.lines("Project", 170, styles.section),
          ...this.lines(project.name, 170, styles.strong),
        ]
      : [];
    const h = Math.max(height(left), height(right)) + 24;
    this.reserve(h + 18);
    this.doc.roundedRect(margin, this.y, this.width, h, 5).fill(colors.light);
    this.block(left, margin + 14, this.y + 12, leftWidth);
    this.block(right, this.right - 184, this.y + 12, 170);
    this.y += h + 14;
  }
  table() {
    const { items } = this.quote;
    const discount = items.some((i) => i.discountAmount.gt(0));
    const gst = items.some((i) => i.taxRate.gt(0) || i.taxAmount.gt(0));
    const cellsFor = (i: Item, index: number) => [
      String(index + 1),
      "",
      i.quantity.toString(),
      i.billableQuantity.toFixed() + " " + i.unit,
      inr(i.unitPrice),
      ...(discount
        ? [i.discountAmount.gt(0) ? inr(i.discountAmount) : ""]
        : []),
      ...(gst ? [inr(i.taxAmount)] : []),
      inr(i.totalAmount),
    ];
    const values = items.map(cellsFor);
    const cols = [
      { label: "Sr. No.", w: 33 },
      { label: "Item / Description", w: 0 },
      { label: "Qty", w: 27 },
      { label: "Billable Qty", w: 57 },
      { label: "Rate", w: 58 },
      ...(discount ? [{ label: "Discount", w: 54 }] : []),
      ...(gst ? [{ label: "GST", w: 52 }] : []),
      { label: "Amount", w: 64 },
    ];
    // Distribute spare width according to actual number lengths before fitting individual cells.
    const spare = this.width - 117 - cols.reduce((n, c) => n + c.w, 0);
    const extra = cols.map(({ w, label }, j) => {
      if (j < 2) return 0;
      const doc = this.font({ ...styles.number, bold: label === "Amount" });
      return Math.max(
        0,
        ...values.map((row) => doc.widthOfString(row[j]) + 10 - w),
      );
    });
    const fraction = Math.min(
      1,
      spare /
        Math.max(
          1,
          extra.reduce((a, b) => a + b, 0),
        ),
    );
    cols.forEach((c, j) => (c.w += extra[j] * fraction));
    cols[1].w = this.width - cols.reduce((n, c) => n + c.w, 0);
    const descWidth = cols[1].w - 10;
    const header = () => {
      this.doc
        .roundedRect(margin, this.y, this.width, 27, 3)
        .fill(this.palette.navy);
      let x = margin;
      cols.forEach(({ label, w }, j) => {
        this.text(label, x + 5, this.y + 8, w - 10, styles.header, j > 1);
        x += w;
      });
      this.y += 27;
    };
    let needsHeader = true;
    for (const [index, i] of items.entries()) {
      const rows = [
        ...this.lines(i.name, descWidth, styles.item),
        ...this.lines(i.description, descWidth, styles.small),
        ...this.lines(dimensions(i), descWidth, styles.small),
      ];
      const cells = values[index];
      const rowHeight = Math.max(height(rows), gst ? 24 : 14) + 14;
      const available = this.bottom - this.y - (needsHeader ? 27 : 0);
      const fullPage = this.bottom - (margin + 36) - 27;
      if (rowHeight > available && (rowHeight <= fullPage || available < 85)) {
        this.page();
        needsHeader = true;
      }
      if (needsHeader) {
        header();
        needsHeader = false;
      }
      let first = true;
      while (rows.length) {
        let h = 0;
        const part: Line[] = [];
        while (rows.length && this.y + 14 + h + rows[0].height <= this.bottom) {
          const row = rows.shift()!;
          part.push(row);
          h += row.height;
        }
        this.block(part, margin + cols[0].w + 5, this.y + 7, descWidth);
        if (first) {
          let x = margin;
          cols.forEach(({ w, label }, j) => {
            this.text(
              cells[j],
              x + 5,
              this.y + 7,
              w - 10,
              label === "Amount"
                ? { ...styles.number, bold: true }
                : styles.number,
              j > 1,
            );
            if (label === "GST")
              this.text(
                i.taxRate + "%",
                x + 5,
                this.y + 19,
                w - 10,
                styles.small,
                true,
              );
            x += w;
          });
        }
        this.y += Math.max(h, first && gst ? 24 : 14) + 14;
        this.rule(this.y);
        first = false;
        if (rows.length) {
          this.page();
          header();
        }
      }
    }
  }
  summary() {
    const q = this.quote;
    const entries = [
      ["Subtotal", q.subtotal],
      ["Item Discount", q.itemDiscounts],
      ["Additional Discount", q.discountAmount],
      ["Taxable Amount", q.taxableAmount],
      ["CGST", q.cgstAmount],
      ["SGST", q.sgstAmount],
      ["IGST", q.igstAmount],
    ] as const;
    const visible = entries.filter(
      ([label, v]) =>
        label === "Subtotal" || label === "Taxable Amount" || v.gt(0),
    );
    const words = this.lines(amountInWords(q.totalAmount), 220, styles.strong);
    const extras = [
      ["Terms and Conditions", q.termsAndConditions],
      ["Additional Notes", q.notes],
    ] as const;
    const notes = extras.flatMap(([title, v]) =>
      v?.trim() ? [{ title, rows: this.lines(v, 220) }] : [],
    );
    const notesHeight = notes.reduce((sum, n) => sum + height(n.rows) + 30, 0);
    const left = height(words) + 22;
    const right = visible.length * 16 + 39;
    const inline = left + notesHeight <= right + 100;
    const signatureHeight =
      height(this.lines("For " + q.company.name, 235, styles.strong)) + 100;
    const h = inline
      ? Math.max(left + notesHeight, right + signatureHeight)
      : Math.max(left, right);
    this.reserve(h + 20);
    this.y += 18;
    this.text("Amount in words", margin, this.y, 220, styles.section);
    this.block(words, margin, this.y + 18, 220);
    const x = this.right - 267;
    let y = this.y;
    for (const [label, v] of visible) {
      this.text(label, x + 10, y, 106, styles.body);
      this.text(
        (label.endsWith("Discount") ? "−" : "") + inr(v),
        x + 118,
        y,
        139,
        styles.body,
        true,
      );
      y += 16;
    }
    this.doc.roundedRect(x, y + 2, 267, 34, 4).fill(colors.light);
    this.text("Grand Total", x + 10, y + 10, 91, styles.total);
    this.text(inr(q.totalAmount), x + 102, y + 10, 155, styles.total, true);
    if (inline) {
      let top = this.y + left;
      for (const note of notes) {
        this.text(note.title, margin, top + 12, 220, styles.section);
        this.block(note.rows, margin, top + 29, 220);
        top += height(note.rows) + 30;
      }
      this.y += right;
    } else {
      this.y += h;
      const present = extras.filter(([, value]) => value?.trim());
      present.forEach(([title, v], index) =>
        this.section(
          title,
          v,
          index === present.length - 1 ? signatureHeight : 0,
        ),
      );
    }
  }
  section(title: string, value: string | null, keepAfter: number) {
    const rows = this.lines(value, this.width);
    if (!rows.length) return;
    const complete = height(rows) + 38 + keepAfter;
    if (complete <= this.bottom - margin - 36) this.reserve(complete);
    while (rows.length) {
      this.reserve(38 + rows[0].height);
      this.y += 17;
      this.text(title, margin, this.y, this.width, styles.section);
      this.y += 19;
      const remainingAtStart = rows.length;
      while (rows.length && this.y + rows[0].height <= this.bottom) {
        // Keep a few closing lines with the signature rather than isolating it.
        if (
          keepAfter &&
          rows.length < remainingAtStart &&
          rows.length <= 8 &&
          this.y + height(rows) + keepAfter > this.bottom
        )
          break;
        const row = rows.shift()!;
        this.text(row.text, margin, this.y, this.width, row.style);
        this.y += row.height;
      }
      if (rows.length) this.page();
    }
  }
  signature() {
    const rows = this.lines(
      "For " + this.quote.company.name,
      235,
      styles.strong,
    );
    this.reserve(height(rows) + 100);
    this.y += 23;
    const x = this.right - 235;
    this.block(rows, x, this.y, 235);
    this.y += height(rows) + 52;
    this.rule(this.y, x, 235);
    this.text("Authorized Signature", x, this.y + 8, 235, styles.small);
  }
  footer() {
    const { count } = this.doc.bufferedPageRange();
    for (let n = 0; n < count; n++) {
      this.doc.switchToPage(n);
      const y = this.doc.page.height - margin - 11;
      this.rule(y - 10);
      this.text(this.quote.quotationNo, margin, y, 170, styles.small);
      this.text("Powered by Deevotics One", margin + 202, y, 170, styles.small);
      this.text(
        `Page ${n + 1} of ${count}`,
        this.right - 125,
        y,
        125,
        styles.small,
        true,
      );
    }
  }
  render() {
    this.header();
    this.recipient();
    this.table();
    this.summary();

    this.signature();
    this.footer();
  }
}

export async function pdf(q: Quote): Promise<Buffer> {
  const logo = await companyLogo(q.company.quotationLogoUrl);
  return new Promise((resolve, reject) => {
    const layout = new QuotationDocument(q, logo);
    const chunks: Buffer[] = [];
    layout.doc
      .on("data", (chunk) => chunks.push(chunk))
      .on("error", reject)
      .on("end", () => resolve(Buffer.concat(chunks)));
    layout.render();
    layout.doc.end();
  });
}
