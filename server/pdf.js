import PDFDocument from "pdfkit";
import { PDFDocument as EditablePdfDocument } from "pdf-lib";

function text(value) {
  return String(value ?? "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "?");
}

function money(amountCents, currency) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: String(currency).toUpperCase(),
    currencyDisplay: "code",
  }).format(Number(amountCents) / 100);
}

function date(value) {
  if (!value) return "-";
  const parsed = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? text(value) : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "UTC" }).format(parsed);
}

function safeColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value ?? "") ? value : fallback;
}

function newDocument(config = {}) {
  const pageSizes = { a4: "A4", letter: "LETTER", legal: "LEGAL" };
  const margins = { narrow: 32, normal: 48, wide: 64 };
  const document = new PDFDocument({
    size: pageSizes[config.pageSize] ?? "A4",
    layout: config.orientation === "landscape" ? "landscape" : "portrait",
    margin: margins[config.margin] ?? 48,
    info: { Creator: "Smart Invoice Pro" },
  });
  const chunks = [];
  document.on("data", (chunk) => chunks.push(chunk));
  const result = new Promise((resolve, reject) => {
    document.once("end", () => resolve(Buffer.concat(chunks)));
    document.once("error", reject);
  });
  return { document, result };
}

async function applyLetterhead(pdf, business) {
  if (!Buffer.isBuffer(business?.letterhead)) return pdf;
  const source = await EditablePdfDocument.load(pdf);
  const output = await EditablePdfDocument.create();
  let backgroundPdf;
  let backgroundImage;
  if (business.letterheadMimeType === "application/pdf") {
    [backgroundPdf] = await output.embedPdf(business.letterhead, [0]);
  } else if (business.letterheadMimeType === "image/png") {
    backgroundImage = await output.embedPng(business.letterhead);
  } else if (business.letterheadMimeType === "image/jpeg") {
    backgroundImage = await output.embedJpg(business.letterhead);
  } else {
    throw new TypeError("The stored letterhead has an unsupported format.");
  }
  for (const sourcePage of source.getPages()) {
    const { width, height } = sourcePage.getSize();
    const page = output.addPage([width, height]);
    if (backgroundPdf) page.drawPage(backgroundPdf, { x: 0, y: 0, width, height });
    else page.drawImage(backgroundImage, { x: 0, y: 0, width, height });
    page.drawPage(await output.embedPage(sourcePage), { x: 0, y: 0, width, height });
  }
  return Buffer.from(await output.save());
}

function addHeader(document, business, title, number, accent, layout = "classic", shape = "none", showLogo = true) {
  const safeAccent = safeColor(accent, "#315eea");
  const validLayouts = new Set(["classic", "centered", "compact", "modern"]);
  const selectedLayout = validLayouts.has(layout) ? layout : "classic";
  const left = document.page.margins.left;
  const right = document.page.width - document.page.margins.right;
  const width = right - left;
  const contact = [business?.address, business?.email, business?.phone].filter(Boolean).map(text).join(" | ");
  const logo = showLogo && Buffer.isBuffer(business?.logo) ? business.logo : null;
  const drawLogo = (x, y, width, height) => {
    if (logo) document.image(logo, x, y, { fit: [width, height] });
  };

  if (shape === "top-rule") {
    document.save().fillColor(safeAccent).rect(left, 28, width, 5).fill().restore();
  } else if (shape === "corner") {
    document.save().fillColor(safeAccent).moveTo(right - 38, 28).lineTo(right, 28).lineTo(right, 66).closePath().fill().restore();
  }

  if (selectedLayout === "centered") {
    drawLogo(left + (width - 48) / 2, 38, 48, 48);
    document.fillColor(safeAccent).font("Helvetica-Bold").fontSize(21)
      .text(text(business?.name || "Business"), left, logo ? 94 : 52, { width, align: "center" });
    document.fillColor("#64748b").font("Helvetica").fontSize(9).text(contact, left, document.y, { width, align: "center" });
    document.moveDown(0.7);
    document.fillColor(safeAccent).font("Helvetica-Bold").fontSize(15).text(`${text(title)}  ${text(number)}`, left, document.y, { width, align: "center" });
    document.y += 14;
    return;
  }

  if (selectedLayout === "compact") {
    drawLogo(right - 50, 41, 48, 48);
    document.fillColor(safeAccent).font("Helvetica-Bold").fontSize(17)
      .text(text(title), left, 47, { width: width * 0.34 });
    document.fillColor("#172033").font("Helvetica-Bold").fontSize(10)
      .text(text(number), left, 69, { width: width * 0.34 });
    document.fillColor(safeAccent).font("Helvetica-Bold").fontSize(13)
      .text(text(business?.name || "Business"), left + width * 0.35, 45, { width: width * 0.65, align: "right" });
    document.fillColor("#64748b").font("Helvetica").fontSize(8)
      .text(contact, left + width * 0.35, 65, { width: width * 0.65, align: "right" });
    document.y = 112;
    return;
  }

  if (selectedLayout === "modern") {
    document.save().fillColor(safeAccent).rect(left, 38, width, 112).fill().restore();
    drawLogo(left + 16, 59, 58, 58);
    const textX = logo ? left + 87 : left + 17;
    const textWidth = logo ? width - 105 : width - 35;
    document.fillColor("#ffffff").font("Helvetica-Bold").fontSize(21)
      .text(text(business?.name || "Business"), textX, 55, { width: textWidth });
    document.fillColor("#eef2ff").font("Helvetica").fontSize(9)
      .text(contact, textX, document.y + 7, { width: textWidth });
    document.fillColor("#ffffff").font("Helvetica-Bold").fontSize(13)
      .text(`${text(title)}  ${text(number)}`, left + 17, 119, { width: width - 35 });
    document.y = 170;
    return;
  }

  drawLogo(left, 43, 55, 55);
  const textX = logo ? left + 70 : left;
  const textWidth = logo ? width - 70 : width;
  document.fillColor(safeAccent).font("Helvetica-Bold").fontSize(23)
    .text(text(business?.name || "Business"), textX, 45, { width: textWidth });
  document.fillColor("#64748b").font("Helvetica").fontSize(9)
    .text(contact, textX, document.y + 4, { width: textWidth });
  document.y = Math.max(document.y, 108);
  document.moveDown(0.4);
  document.fillColor(safeAccent).font("Helvetica-Bold").fontSize(16).text(text(title), { continued: true });
  document.fillColor("#172033").fontSize(12).text(`  ${text(number)}`, { align: "right" });
  document.moveDown(0.8);
}

function addInvoiceItems(document, items, currency, headerColor, config = {}, defaultTaxRateBps = 0) {
  const left = document.page.margins.left;
  const width = document.page.width - document.page.margins.left - document.page.margins.right;
  const fractions = [0.30, 0.07, 0.09, 0.17, 0.14, 0.09, 0.14];
  const columns = fractions.map((fraction) => width * fraction);
  const spacing = config.spacing === "compact" ? 5 : config.spacing === "spacious" ? 13 : 9;
  const minimal = config.tableLayout === "minimal";
  const striped = config.tableLayout === "striped";
  const row = (item, header = false) => {
    const color = header && !minimal ? "#ffffff" : "#172033";
    const background = header && !minimal
      ? safeColor(headerColor, "#172033")
      : striped && item.rowIndex % 2 === 1 ? "#f0f4f1" : null;
    const values = header
      ? ["Description", "Qty", "Unit", "Unit price", "Discount", "VAT", "Total"]
      : [
          text(item.description),
          text(item.quantity),
          text(item.unit ?? "unit"),
          money(item.unitPriceCents, currency),
          Number(item.discountCents) > 0 ? `-${money(item.discountCents, currency)}` : "-",
          `${Number(item.taxRateBps ?? defaultTaxRateBps) / 100}%`,
          money(item.lineTotalCents, currency),
        ];
    const descriptionHeight = header ? 0 : document.heightOfString(values[0], { width: columns[0] - 10 });
    const height = header ? 25 : Math.max(26, descriptionHeight + spacing);
    if (background) document.save().fillColor(background).rect(left, document.y, width, height).fill().restore();
    const y = document.y + (header ? 7 : Math.max(4, (height - 10) / 2));
    let x = left;
    document.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(8);
    values.forEach((value, index) => {
      const cellWidth = columns[index];
      document.fillColor(color).text(value, x + 4, y, {
        width: cellWidth - 8,
        height: height - 5,
        align: index === 0 || index === 2 ? "left" : "right",
      });
      x += cellWidth;
    });
    document.y += height;
    if (!header) {
      document.strokeColor("#e2e8f0").moveTo(left, document.y).lineTo(left + width, document.y).stroke();
    }
  };
  row({}, true);
  for (const [rowIndex, item] of items.entries()) {
    const descriptionHeight = document.heightOfString(text(item.description), { width: columns[0] - 10 }) + spacing;
    if (document.y + Math.max(26, descriptionHeight) > document.page.height - document.page.margins.bottom - 20) {
      document.addPage();
      row({}, true);
    }
    row({ ...item, rowIndex });
  }
}

function addTotals(document, invoice, totalColor) {
  if (document.y > document.page.height - document.page.margins.bottom - 130) document.addPage();
  const left = document.page.margins.left;
  const width = document.page.width - document.page.margins.left - document.page.margins.right;
  const labelX = left + width * 0.55;
  const amountX = left + width * 0.73;
  const amountWidth = width * 0.27;
  const line = (label, amount, bold = false, color = "#172033") => {
    document.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(10).fillColor(color)
      .text(text(label), labelX, document.y + 5, { width: width * 0.18 })
      .text(text(amount), amountX, document.y + 5, { width: amountWidth, align: "right" });
    document.y += 21;
  };
  line("Subtotal", money(invoice.subtotalCents, invoice.currency));
  if (Number(invoice.discountCents) > 0) line("Discount", `-${money(invoice.discountCents, invoice.currency)}`);
  line("VAT", money(invoice.taxCents, invoice.currency));
  line("Total", money(invoice.totalCents, invoice.currency), true, safeColor(totalColor, "#172033"));
  if (invoice.amountPaidCents !== undefined) {
    line("Paid", money(invoice.amountPaidCents, invoice.currency));
    if (Number(invoice.creditedCents) > 0) line("Credit notes", money(invoice.creditedCents, invoice.currency));
    line("Balance due", money(Math.max(0, invoice.totalCents - invoice.amountPaidCents - Number(invoice.creditedCents ?? 0)), invoice.currency), true);
  }
}

function addInvoiceAssets(document, business) {
  const signature = Buffer.isBuffer(business?.signature) ? business.signature : null;
  const stamp = Buffer.isBuffer(business?.stamp) ? business.stamp : null;
  if (!signature && !stamp) return;
  const left = document.page.margins.left;
  const right = document.page.width - document.page.margins.right;
  if (document.y + 105 > document.page.height - document.page.margins.bottom) document.addPage();
  const top = document.y + 18;
  if (signature) {
    document.image(signature, left, top, { fit: [150, 48] });
    document.font("Helvetica").fontSize(8).fillColor("#64748b").text("Authorized signature", left, top + 52);
  }
  if (stamp) {
    document.image(stamp, right - 75, top, { fit: [75, 75] });
    document.font("Helvetica").fontSize(8).fillColor("#64748b").text("Company stamp", right - 75, top + 78, { width: 75, align: "center" });
  }
  document.y = top + 96;
}

function addInvoicePhotos(document, photos) {
  if (!Array.isArray(photos) || photos.length === 0) return;
  const left = document.page.margins.left;
  const width = document.page.width - document.page.margins.left - document.page.margins.right;
  document.moveDown(0.8);
  if (document.y + 28 > document.page.height - document.page.margins.bottom) document.addPage();
  document.font("Helvetica-Bold").fontSize(10).fillColor("#172033").text("Additional photos");
  for (const photo of photos) {
    if (!Buffer.isBuffer(photo.content)) continue;
    if (document.y + 220 > document.page.height - document.page.margins.bottom) document.addPage();
    const top = document.y + 8;
    document.image(photo.content, left, top, { fit: [width, 185], align: "center", valign: "center" });
    document.font("Helvetica").fontSize(8).fillColor("#64748b")
      .text(text(photo.name), left, top + 192, { width });
    document.y = top + 210;
  }
}

export async function createInvoicePdf(invoice) {
  const config = invoice.template?.config ?? {};
  const { document, result } = newDocument(config);
  const accent = safeColor(config.primaryColor, "#315eea");
  const backgroundColor = safeColor(config.backgroundColor, "#ffffff");
  const contentLeft = document.page.margins.left;
  const contentWidth = document.page.width - document.page.margins.left - document.page.margins.right;
  const contentAlign = config.position === "center" || config.position === "right" ? config.position : "left";
  if (backgroundColor !== "#ffffff") {
    const paintBackground = () => {
      document.save().fillColor(backgroundColor).rect(0, 0, document.page.width, document.page.height).fill().restore();
    };
    paintBackground();
    document.on("pageAdded", paintBackground);
  }
  if (Buffer.isBuffer(invoice.business?.letterhead)) document.y = 150;
  else addHeader(document, invoice.business, invoice.status === "draft" ? "DRAFT INVOICE" : invoice.status === "void" ? "VOID INVOICE" : "INVOICE", invoice.invoiceNumber, accent, config.layout ?? invoice.business?.invoiceLayout, config.shape, config.showLogo !== false);
  document.fillColor("#172033").font("Helvetica-Bold").fontSize(10).text("Bill to", contentLeft, document.y, { width: contentWidth, align: contentAlign });
  document.font("Helvetica").fontSize(10).text(text(invoice.customer?.name), contentLeft, document.y, { width: contentWidth, align: contentAlign });
  if (invoice.customer?.company) document.text(text(invoice.customer.company), contentLeft, document.y, { width: contentWidth, align: contentAlign });
  for (const value of [invoice.customer?.email, invoice.customer?.phone, invoice.customer?.billingAddress, invoice.customer?.kraPin && `KRA PIN: ${invoice.customer.kraPin}`]) {
    if (value) document.fillColor("#64748b").fontSize(9).text(text(value), contentLeft, document.y, { width: contentWidth, align: contentAlign });
  }
  document.moveDown(0.6).fillColor("#172033").font("Helvetica-Bold").fontSize(9)
    .text(`Issue date: ${date(invoice.issueDate)}    Due date: ${date(invoice.dueDate)}`, contentLeft, document.y, { width: contentWidth, align: contentAlign });
  document.moveDown(1);
  addInvoiceItems(document, invoice.items, invoice.currency, config.tableHeaderColor ?? "#172033", config, invoice.taxRateBps);
  document.moveDown(0.6);
  addTotals(document, invoice, config.totalColor ?? "#172033");
  if (invoice.notes) document.moveDown(0.7).font("Helvetica-Bold").fontSize(9).fillColor("#172033").text("Notes");
  if (invoice.notes) document.font("Helvetica").fontSize(9).text(text(invoice.notes), contentLeft, document.y, { width: contentWidth, align: contentAlign });
  if (invoice.terms) document.moveDown(0.5).font("Helvetica").fontSize(8).fillColor("#64748b").text(text(invoice.terms), contentLeft, document.y, { width: contentWidth, align: contentAlign });
  if (invoice.template?.config?.footerNote) {
    document.moveDown(1).font("Helvetica").fontSize(9).fillColor("#64748b")
      .text(text(invoice.template.config.footerNote), contentLeft, document.y, { width: contentWidth, align: "center" });
  }
  addInvoicePhotos(document, invoice.photos);
  addInvoiceAssets(document, invoice.business);
  document.end();
  return applyLetterhead(await result, invoice.business);
}

export async function createQuotationPdf(quotation) {
  const { document, result } = newDocument();
  if (Buffer.isBuffer(quotation.business?.letterhead)) document.y = 150;
  else addHeader(
    document,
    quotation.business,
    quotation.status === "draft" ? "DRAFT QUOTATION" : "QUOTATION",
    quotation.quotationNumber,
    undefined,
    quotation.business?.invoiceLayout,
  );
  document.fillColor("#172033").font("Helvetica-Bold").fontSize(10).text("Prepared for");
  document.font("Helvetica").fontSize(10).text(text(quotation.customer?.name || "Walk-in Customer"));
  if (quotation.customer?.company) document.text(text(quotation.customer.company));
  for (const value of [quotation.customer?.email, quotation.customer?.phone, quotation.customer?.billingAddress]) {
    if (value) document.fillColor("#64748b").fontSize(9).text(text(value));
  }
  document.moveDown(0.6).fillColor("#172033").font("Helvetica-Bold").fontSize(9)
    .text(`Issue date: ${date(quotation.issueDate)}    Valid until: ${date(quotation.expiryDate)}`);
  document.moveDown(1);
  addInvoiceItems(document, quotation.items, quotation.currency, "#172033");
  document.moveDown(0.6);
  addTotals(document, quotation, "#172033");
  document.moveDown(0.8).font("Helvetica").fontSize(8).fillColor("#64748b")
    .text("This quotation is an estimate and is subject to acceptance before invoicing.", { width: 500 });
  document.end();
  return applyLetterhead(await result, quotation.business);
}

export async function createReceiptPdf(receipt) {
  const { document, result } = newDocument();
  if (Buffer.isBuffer(receipt.business?.letterhead)) document.y = 150;
  else addHeader(document, receipt.business, "PAYMENT RECEIPT", receipt.receiptNumber, undefined, receipt.business?.invoiceLayout);
  document.fillColor("#64748b").font("Helvetica").fontSize(10).text(`Received: ${date(receipt.receivedAt)}`);
  document.moveDown(1);
  document.fillColor("#172033").font("Helvetica-Bold").fontSize(10).text("Received from");
  document.font("Helvetica").text(text(receipt.customer?.name));
  if (receipt.customer?.company) document.text(text(receipt.customer.company));
  if (receipt.customer?.email) document.fillColor("#64748b").fontSize(9).text(text(receipt.customer.email));
  document.moveDown(1);
  document.font("Helvetica-Bold").fillColor("#172033").fontSize(10).text("Payment details");
  const details = [
    ["Amount received", money(receipt.amountCents, receipt.currency)],
    ["Payment method", text(receipt.method)],
    ["Reference", text(receipt.reference || "-")],
    ["Invoice", text(receipt.allocations.map((allocation) => allocation.invoiceNumber).join(", ") || "-")],
  ];
  for (const [label, value] of details) {
    document.font("Helvetica").fontSize(10).text(label, 48, document.y + 9, { continued: true });
    document.font("Helvetica-Bold").text(value, { align: "right" });
    document.moveDown(0.4);
  }
  const allocated = receipt.allocations.reduce((sum, allocation) => sum + Number(allocation.amountCents), 0);
  if (allocated !== Number(receipt.amountCents)) {
    document.moveDown(0.7).fillColor("#64748b").font("Helvetica").fontSize(9)
      .text(`Allocated to invoices: ${money(allocated, receipt.currency)}`);
  }
  document.moveDown(2).fillColor("#64748b").font("Helvetica").fontSize(9)
    .text("Thank you for your payment.", { align: "center" });
  document.end();
  return applyLetterhead(await result, receipt.business);
}

export async function createDeliveryNotePdf(deliveryNote) {
  const { document, result } = newDocument();
  if (Buffer.isBuffer(deliveryNote.business?.letterhead)) document.y = 150;
  else addHeader(document, deliveryNote.business, "DELIVERY NOTE", deliveryNote.deliveryNumber, undefined, deliveryNote.business?.invoiceLayout);
  document.fillColor("#172033").font("Helvetica-Bold").fontSize(10).text("Deliver to");
  document.font("Helvetica").fontSize(10).text(text(deliveryNote.recipientName));
  if (deliveryNote.deliveryAddress) document.fillColor("#64748b").fontSize(9).text(text(deliveryNote.deliveryAddress));
  document.moveDown(0.8).font("Helvetica-Bold").fontSize(9).fillColor("#172033")
    .text(`Delivery date: ${date(deliveryNote.deliveryDate)}    Invoice: ${text(deliveryNote.invoiceNumber)}`);
  if (deliveryNote.deliveredBy) document.font("Helvetica").fontSize(9).text(`Delivered by: ${text(deliveryNote.deliveredBy)}`);
  document.moveDown(1);
  const left = 48;
  document.save().fillColor("#172033").rect(left, document.y, 500, 25).fill().restore();
  document.fillColor("#ffffff").font("Helvetica-Bold").fontSize(9)
    .text("Description", left + 6, document.y + 7, { width: 390 })
    .text("Qty delivered", left + 396, document.y + 7, { width: 98, align: "right" });
  document.y += 25;
  for (const item of deliveryNote.items) {
    const description = text(item.description);
    const height = Math.max(26, document.heightOfString(description, { width: 378 }) + 12);
    if (document.y + height > 720) document.addPage();
    document.font("Helvetica").fontSize(9).fillColor("#172033")
      .text(description, left + 6, document.y + 7, { width: 378, height: height - 8 })
      .text(text(item.quantity), left + 396, document.y + 7, { width: 98, align: "right" });
    document.y += height;
    document.strokeColor("#e2e8f0").moveTo(left, document.y).lineTo(left + 500, document.y).stroke();
  }
  if (deliveryNote.notes) document.moveDown(1).font("Helvetica-Bold").fontSize(9).text("Notes");
  if (deliveryNote.notes) document.font("Helvetica").fontSize(9).text(text(deliveryNote.notes), { width: 500 });
  if (document.y > 650) document.addPage();
  document.moveDown(2);
  const signatureY = document.y;
  document.strokeColor("#64748b").moveTo(48, signatureY + 28).lineTo(265, signatureY + 28).stroke();
  document.strokeColor("#64748b").moveTo(330, signatureY + 28).lineTo(548, signatureY + 28).stroke();
  document.font("Helvetica").fontSize(8).fillColor("#64748b")
    .text("Received by (name and signature)", 48, signatureY + 34, { width: 217 })
    .text("Date received", 330, signatureY + 34, { width: 218 })
    .moveDown(5)
    .text("Goods received in good condition unless noted above.", { width: 500, align: "center" });
  document.end();
  return applyLetterhead(await result, deliveryNote.business);
}
