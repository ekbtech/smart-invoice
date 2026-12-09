export type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  address: string;
  initials: string;
  color: string;
  invoiceCount?: number;
};

export type Product = {
  id: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  kind?: "product" | "service";
  code?: string;
  unitOfMeasure?: string;
  taxRateBps?: number | null;
};

export type InvoiceItem = {
  id: string;
  productId?: string | null;
  description: string;
  quantity: number;
  unit?: string;
  unitPriceCents: number;
  discountCents?: number;
  taxRateBps?: number;
};

export type InvoicePhoto = {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  createdAt?: string;
};

export type Invoice = {
  id: string;
  number: string;
  customerId: string | null;
  customerName: string;
  customerEmail: string;
  customerCompany?: string;
  customerPhone?: string;
  customerAddress?: string;
  saveCustomerToList?: boolean;
  issueDate: string;
  dueDate: string;
  items: InvoiceItem[];
  subtotalCents: number;
  discountCents?: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  amountPaidCents: number;
  creditedCents?: number;
  currency: string;
  notes: string;
  terms?: string;
  templateId?: string | null;
  templateName?: string | null;
  templateConfig?: {
    primaryColor?: string;
    footerNote?: string;
    layout?: "classic" | "centered" | "compact" | "modern";
    backgroundColor?: string;
    tableHeaderColor?: string;
    totalColor?: string;
    pageSize?: "a4" | "letter" | "legal";
    orientation?: "portrait" | "landscape";
    margin?: "narrow" | "normal" | "wide";
    spacing?: "compact" | "comfortable" | "spacious";
    tableLayout?: "standard" | "striped" | "minimal";
    position?: "left" | "center" | "right";
    shape?: "none" | "top-rule" | "corner";
    showLogo?: boolean;
  } | null;
  deliveryNoteId?: string | null;
  deliveryNoteNumber?: string | null;
  isDraft: boolean;
  isVoid?: boolean;
};

export type Payment = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  amountCents: number;
  currency: string;
  method: string;
  date: string;
  reference: string;
};

export type Quotation = {
  id: string;
  number: string;
  customerId: string | null;
  customerName: string;
  customerEmail?: string;
  customerCompany?: string;
  customerPhone?: string;
  customerAddress?: string;
  saveCustomerToList?: boolean;
  currency: string;
  issueDate: string;
  expiryDate: string;
  status: "draft" | "sent" | "accepted" | "rejected" | "expired" | "converted";
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  items: InvoiceItem[];
  convertedInvoiceId?: string | null;
};

export type AppSettings = {
  businessName: string;
  email: string;
  phone: string;
  address: string;
  currency: string;
  taxRateBps: number;
  lightMode: boolean;
  colorTheme?: "blue" | "emerald" | "violet" | "rose" | "amber";
  invoiceLayout?: "classic" | "centered" | "compact" | "modern";
  logoUrl?: string | null;
  letterheadUrl?: string | null;
  letterheadMimeType?: string | null;
  signatureUrl?: string | null;
  signatureMimeType?: string | null;
  stampUrl?: string | null;
  stampMimeType?: string | null;
};

export type DeliveryNoteInput = {
  deliveryDate: string;
  recipientName: string;
  deliveryAddress: string;
  deliveredBy: string;
  notes: string;
  items: { invoiceItemId: string; quantity: number }[];
};

export type DeliveryNote = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  deliveryNumber: string;
  deliveryDate: string;
};

export type InvoiceStatus = "Paid" | "Pending" | "Overdue" | "Draft" | "Void";

export type View =
  | "Dashboard"
  | "Invoices"
  | "Create Invoice"
  | "All Invoices"
  | "Draft Invoices"
  | "Sent Invoices"
  | "Paid Invoices"
  | "Unpaid Invoices"
  | "Overdue Invoices"
  | "Cancelled Invoices"
  | "Invoice Designer"
  | "Customers"
  | "Add Customer"
  | "Edit Customer"
  | "Customer Statements"
  | "Customer Transactions"
  | "Products"
  | "Add Product"
  | "Services"
  | "Add Service"
  | "Categories"
  | "Units of Measure"
  | "Payments"
  | "All Payments"
  | "Record Payment"
  | "Outstanding Payments"
  | "Payment Methods"
  | "Adjustments"
  | "Proformas"
  | "Quotations"
  | "Recurring"
  | "Reports"
  | "Expenses"
  | "Suppliers"
  | "Tax management"
  | "Smart tools"
  | "Security & Audit Logs"
  | "Integrations"
  | "Notifications"
  | "Staff & User Management"
  | "Subscription plan"
  | "Settings"
  | "Platform admin";
