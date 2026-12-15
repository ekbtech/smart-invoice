import test from "node:test";
import assert from "node:assert/strict";
import { businessUserSchema, calculateExpenseTax, calculateInvoice, createInvoiceSchema, createQuotationSchema, expenseSchema, loginSchema, productSchema, recurringInvoiceSchema, registerSchema, resetBusinessUserPasswordSchema, supplierSchema } from "./domain.js";

test("login validates email and defaults to a temporary session", () => {
  const credentials = { email: "  OWNER@example.com ", password: "passphrase" };
  assert.deepEqual(loginSchema.parse(credentials), { ...credentials, email: "owner@example.com", rememberMe: false });
  assert.equal(loginSchema.parse({ ...credentials, rememberMe: true }).rememberMe, true);
  assert.equal(loginSchema.safeParse({ ...credentials, rememberMe: "yes" }).success, false);
});

test("business admin-created accounts accept a four-character password and normalize email", () => {
  const input = {
    fullName: "Evans Kimani",
    email: "  EVANS@example.com ",
    password: "1234",
    role: "accountant",
  };
  assert.equal(businessUserSchema.parse(input).email, "evans@example.com");
  assert.equal(businessUserSchema.safeParse({ ...input, password: "123" }).success, false);
  assert.equal(businessUserSchema.safeParse({ ...input, role: "owner" }).success, false);
  assert.equal(businessUserSchema.safeParse({ ...input, role: "admin" }).success, true);
  const registration = {
    businessName: "Lumina Studio",
    fullName: input.fullName,
    email: input.email,
    password: "A secure password 123!",
    termsAccepted: true,
  };
  assert.equal(registerSchema.safeParse(registration).success, true);
  assert.equal(registerSchema.safeParse({ ...registration, termsAccepted: false }).success, false);
  assert.equal(registerSchema.safeParse({ ...registration, password: "short" }).success, false);
});

test("business password resets accept only bounded passwords", () => {
  assert.equal(resetBusinessUserPasswordSchema.parse({ password: "1234" }).password, "1234");
  assert.equal(resetBusinessUserPasswordSchema.safeParse({ password: "123" }).success, false);
  assert.equal(resetBusinessUserPasswordSchema.safeParse({ password: "a".repeat(129) }).success, false);
});

test("invoice calculation uses integer cents and configured VAT", () => {
  const result = calculateInvoice([
    { description: "Design", quantity: 1, unitPriceCents: 8500000 },
    { description: "Consultation", quantity: 1.5, unitPriceCents: 20000 },
  ], 0, 1600);
  assert.equal(result.subtotalCents, 8530000);
  assert.equal(result.taxCents, 1364800);
  assert.equal(result.totalCents, 9894800);
  assert.equal(result.items.reduce((sum, item) => sum + item.lineTotalCents, 0), result.totalCents);
});

test("invoice discount is allocated to lines and total, tax, and items reconcile", () => {
  const result = calculateInvoice([
    { description: "First", quantity: 1, unitPriceCents: 10001, discountCents: 100, taxRateBps: 1600 },
    { description: "Second", quantity: 2, unitPriceCents: 5000, taxRateBps: 800 },
  ], 1001, 1600);
  assert.equal(result.discountCents, 1101);
  assert.equal(result.items.reduce((sum, item) => sum + item.lineDiscountCents, 0), result.discountCents);
  assert.equal(result.items.reduce((sum, item) => sum + item.lineTaxCents, 0), result.taxCents);
  assert.equal(result.items.reduce((sum, item) => sum + item.lineTotalCents, 0), result.totalCents);
});

test("discounts cannot exceed taxable line amounts", () => {
  assert.throws(() => calculateInvoice([
    { description: "Item", quantity: 1, unitPriceCents: 100 },
  ], 101, 1600), /discount cannot exceed/);
});

test("drafts can be saved before line items are complete, but issued invoices cannot", () => {
  const invoice = {
    customerId: "8a50a9bd-b2c8-4ed8-891f-4644ec94e703",
    dueDate: "2026-12-01",
    items: [{ description: "Item", quantity: 1.0001, unitPriceCents: 100 }],
  };
  assert.equal(createInvoiceSchema.safeParse(invoice).success, false);
  assert.equal(createInvoiceSchema.safeParse({ dueDate: invoice.dueDate, items: [] }).success, true);
  assert.equal(createInvoiceSchema.safeParse({
    ...invoice,
    items: [{ description: "", quantity: 0, unitPriceCents: 0 }],
  }).success, true);
  assert.equal(createInvoiceSchema.safeParse({
    ...invoice,
    issueNow: true,
    items: [{ description: "", quantity: 0, unitPriceCents: 0 }],
  }).success, false);
  assert.equal(createQuotationSchema.safeParse({
    expiryDate: "2026-12-20",
    items: [{ description: "", quantity: 0, unitPriceCents: 0 }],
  }).success, false);
});

test("recurring schedules require complete items and valid date ranges", () => {
  const schedule = {
    customerId: "8a50a9bd-b2c8-4ed8-891f-4644ec94e703",
    frequency: "monthly",
    nextRunAt: "2026-12-20",
    endDate: "2027-12-20",
    invoice: {
      dueDate: "2027-01-03",
      dueInDays: 14,
      currency: "KES",
      taxRateBps: 1600,
      items: [{ description: "Monthly service", quantity: 1, unitPriceCents: 5000 }],
    },
  };
  assert.equal(recurringInvoiceSchema.safeParse(schedule).success, true);
  assert.equal(recurringInvoiceSchema.safeParse({
    ...schedule,
    endDate: "2026-12-01",
  }).success, false);
  assert.equal(recurringInvoiceSchema.safeParse({
    ...schedule,
    invoice: { ...schedule.invoice, items: [{ description: "", quantity: 0, unitPriceCents: 0 }] },
  }).success, false);
});

test("invoices and quotations accept no customer or an unregistered manual recipient", () => {
  const invoice = {
    dueDate: "2026-12-20",
    items: [{ description: "Consultation", quantity: 1, unitPriceCents: 5000 }],
  };
  const optionalInvoice = createInvoiceSchema.parse(invoice);
  assert.equal(optionalInvoice.customerId, null);
  assert.equal(optionalInvoice.recipientName, "");
  assert.equal(optionalInvoice.saveCustomerToList, false);

  const manualRecipient = {
    ...invoice,
    recipientName: "Walk-in recipient",
    recipientEmail: "recipient@example.test",
    recipientAddress: "Nairobi",
  };
  assert.equal(createInvoiceSchema.parse(manualRecipient).recipientName, "Walk-in recipient");
  assert.equal(createInvoiceSchema.safeParse({ ...manualRecipient, recipientEmail: "not-an-email" }).success, false);
  assert.equal(createQuotationSchema.parse({
    items: invoice.items,
    expiryDate: "2027-01-20",
  }).customerId, null);
});

test("invoice design settings are validated and retained for the generated document", () => {
  const invoice = {
    customerId: "8a50a9bd-b2c8-4ed8-891f-4644ec94e703",
    dueDate: "2026-12-01",
    items: [{ description: "Item", quantity: 1, unitPriceCents: 100 }],
    templateConfig: {
      primaryColor: "#168047",
      layout: "modern",
      backgroundColor: "#fcf8f2",
      tableHeaderColor: "#1d5e3a",
      totalColor: "#168047",
      pageSize: "letter",
      orientation: "landscape",
      margin: "narrow",
      spacing: "compact",
      tableLayout: "striped",
      position: "center",
      shape: "corner",
      showLogo: false,
    },
  };
  assert.deepEqual(createInvoiceSchema.parse(invoice).templateConfig, invoice.templateConfig);
  assert.equal(createInvoiceSchema.parse({ ...invoice, items: [{ description: "Item", quantity: 1, unitPriceCents: 100 }] }).items[0].unit, "unit");
  assert.equal(createInvoiceSchema.safeParse({
    ...invoice,
    templateConfig: { ...invoice.templateConfig, primaryColor: "javascript:alert(1)" },
  }).success, false);
  assert.equal(createInvoiceSchema.safeParse({
    ...invoice,
    templateConfig: { ...invoice.templateConfig, shape: "script" },
  }).success, false);
});

test("supplier and expense inputs are validated and normalized", () => {
  assert.equal(supplierSchema.parse({ name: "  Office Co " }).name, "Office Co");
  assert.equal(supplierSchema.safeParse({ name: "", email: "not-an-email" }).success, false);
  const expense = expenseSchema.parse({
    expenseDate: "2026-03-10", category: "Supplies", description: "Printer paper",
    subtotalCents: 10000, taxRateBps: 1600, currency: "KES",
  });

  test("product and service catalog inputs retain type, code, unit, and tax", () => {
    const service = productSchema.parse({
      kind: "service",
      name: "  Consulting ",
      code: "CONSULT-01",
      unitOfMeasure: "hour",
      unitPriceCents: 5000,
      taxRateBps: 1600,
    });
    assert.equal(service.name, "Consulting");
    assert.equal(service.kind, "service");
    assert.equal(service.unitOfMeasure, "hour");
    assert.equal(productSchema.safeParse({ ...service, kind: "subscription" }).success, false);
    assert.equal(productSchema.safeParse({ ...service, unitOfMeasure: "" }).success, false);
    assert.equal(productSchema.safeParse({ ...service, taxRateBps: 10001 }).success, false);
  });
  assert.equal(expense.supplierId, null);
  assert.equal(expenseSchema.safeParse({ ...expense, taxRateBps: 10001 }).success, false);
  assert.equal(expenseSchema.safeParse({ ...expense, currency: "KES-1" }).success, false);
});

test("input VAT uses integer-cent rounding", () => {
  assert.equal(calculateExpenseTax(10001, 1600), 1600);
  assert.equal(calculateExpenseTax(1, 5000), 1);
  assert.equal(calculateExpenseTax(10000, 0), 0);
});
