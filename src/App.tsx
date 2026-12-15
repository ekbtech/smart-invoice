import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, Bell, BriefcaseBusiness, CalendarDays, Check, Download,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, CreditCard, FileBarChart, FilePlus2,
  FileText, LayoutDashboard, LogOut, Menu, MoreHorizontal, Package, Plus, Search, Settings,
  Palette, ShieldCheck, Sun, Users, WalletCards, X, Truck, Receipt, Lightbulb, Plug,
} from "lucide-react";
import AccountSecurity from "./components/AccountSecurity";
import AdjustmentNotesPage from "./components/AdjustmentNotesPage";
import AuthPage from "./components/AuthPage";
import BusinessAdministration from "./components/BusinessAdministration";
import BusinessDialog from "./components/BusinessDialog";
import BusinessBranding from "./components/BusinessBranding";
import { ExpensesPage, IntegrationsPage, SecurityAuditPage, SmartToolsPage, SuppliersPage, TaxManagementPage } from "./components/BusinessModules";
import DeliveryNoteDialog from "./components/DeliveryNoteDialog";
import InvoiceDetail from "./components/InvoiceDetail";
import InvoiceDialog from "./components/InvoiceDialog";
import InvoiceLoadingScreen from "./components/InvoiceLoadingScreen";
import InvoiceTemplates from "./components/InvoiceTemplates";
import Modal from "./components/Modal";
import NotificationCenter from "./components/NotificationCenter";
import PlatformAdminPage from "./components/PlatformAdminPage";
import PublicSite, { type PublicPage } from "./components/PublicSite";
import PaymentDialog from "./components/PaymentDialog";
import ProformasPage from "./components/ProformasPage";
import QuotationDialog from "./components/QuotationDialog";
import RecordDialog from "./components/RecordDialog";
import RecurringInvoicesPage from "./components/RecurringInvoicesPage";
import SubscriptionPanel from "./components/SubscriptionPanel";
import { initialCustomers, initialInvoices, initialPayments, initialProducts, initialSettings } from "./data";
import { apiRequest, loadWorkspaceData, removeInvoicePhoto, updateBusinessSettings, uploadInvoicePhoto, type Session } from "./lib/api";
import { downloadCsv, downloadPdf } from "./lib/download";
import type { AppSettings, Customer, DeliveryNote, DeliveryNoteInput, Invoice, InvoiceStatus, Payment, Product, Quotation, View } from "./types";
import { formatDate, formatMoney, getInvoiceNumber, getInvoiceStatus, makeId, readStorage } from "./utils";

type Dialog = "invoice" | "customer" | "product" | "service" | "payment" | "detail" | "delivery-note" | "quotation" | "workspace" | "add-business" | null;
type StatusFilter = "All" | InvoiceStatus;
type AppMode = "checking" | "auth" | "demo" | "server" | "unavailable";

const publicPages: Record<string, PublicPage> = {
  "/": "home",
  "/about": "about",
  "/features": "features",
  "/pricing": "pricing",
  "/contact": "contact",
  "/terms": "terms",
  "/privacy": "privacy",
};

const protectedViews: Record<string, View> = {
  "/dashboard": "Dashboard",
  "/dashboard/invoices": "Invoices",
  "/dashboard/quotations": "Quotations",
  "/dashboard/customers": "Customers",
  "/dashboard/products": "Products",
  "/dashboard/inventory": "Products",
  "/dashboard/expenses": "Expenses",
  "/dashboard/payments": "Payments",
  "/dashboard/reports": "Reports",
  "/dashboard/settings": "Settings",
};

function dashboardPathForView(view: View) {
  if (view === "Dashboard") return "/dashboard";
  if (["Invoices", "Create Invoice", "All Invoices", "Draft Invoices", "Sent Invoices", "Paid Invoices", "Unpaid Invoices", "Overdue Invoices", "Cancelled Invoices"].includes(view)) return "/dashboard/invoices";
  if (["Quotations", "Proformas", "Recurring", "Adjustments"].includes(view)) return "/dashboard/quotations";
  if (["Customers", "Add Customer", "Edit Customer", "Customer Statements", "Customer Transactions"].includes(view)) return "/dashboard/customers";
  if (["Products", "Add Product", "Services", "Add Service", "Categories", "Units of Measure"].includes(view)) return "/dashboard/products";
  if (view === "Expenses" || view === "Suppliers") return "/dashboard/expenses";
  if (["Payments", "All Payments", "Record Payment", "Outstanding Payments", "Payment Methods"].includes(view)) return "/dashboard/payments";
  if (["Reports", "Tax management"].includes(view)) return "/dashboard/reports";
  if (["Settings", "Staff & User Management", "Security & Audit Logs", "Integrations", "Subscription plan"].includes(view)) return "/dashboard/settings";
  return "/dashboard";
}

function authPageForPath(path: string, search: string): "login" | "register" | "forgot" | "verify" | null {
  if (path === "/login") return "login";
  if (path === "/register") return "register";
  if (path === "/forgot-password" || (path === "/" && new URLSearchParams(search).has("passwordResetToken"))) return "forgot";
  if (path === "/verify-email") return "verify";
  return null;
}

const navigation: { label: View; icon: typeof LayoutDashboard; section: "main" | "manage" | "tools" }[] = [
  { label: "Dashboard", icon: LayoutDashboard, section: "main" },
  { label: "Invoices", icon: FileText, section: "main" },
  { label: "Invoice Designer", icon: Palette, section: "main" },
  { label: "Customers", icon: Users, section: "manage" },
  { label: "Products", icon: Package, section: "manage" },
  { label: "Expenses", icon: Receipt, section: "manage" },
  { label: "Suppliers", icon: Truck, section: "manage" },
  { label: "Reports", icon: FileBarChart, section: "manage" },
  { label: "Tax management", icon: FileBarChart, section: "manage" },
  { label: "Notifications", icon: Bell, section: "manage" },
  { label: "Smart tools", icon: Lightbulb, section: "tools" },
  { label: "Settings", icon: Settings, section: "tools" },
  { label: "Platform admin", icon: ShieldCheck, section: "tools" },
];

const quickNavigation: { label: string; view: View }[] = [
  { label: "Dashboard", view: "Dashboard" },
  { label: "Invoice Management", view: "Invoices" },
  { label: "Customers", view: "Customers" },
  { label: "Products", view: "Products" },
  { label: "Quotations", view: "Quotations" },
  { label: "Proformas", view: "Proformas" },
  { label: "Recurring", view: "Recurring" },
  { label: "Reports & Analytics", view: "Reports" },
  { label: "Settings", view: "Settings" },
];

const submenuNavigation: Partial<Record<View, { label: string; view: View; icon: typeof LayoutDashboard }[]>> = {
  Invoices: [
    { label: "Create Invoice", view: "Create Invoice", icon: FilePlus2 },
    { label: "All Invoices", view: "All Invoices", icon: FileText },
    { label: "Draft Invoices", view: "Draft Invoices", icon: FileText },
    { label: "Sent Invoices", view: "Sent Invoices", icon: FileText },
    { label: "Paid Invoices", view: "Paid Invoices", icon: Check },
    { label: "Unpaid Invoices", view: "Unpaid Invoices", icon: WalletCards },
    { label: "Overdue Invoices", view: "Overdue Invoices", icon: CalendarDays },
    { label: "Cancelled Invoices", view: "Cancelled Invoices", icon: X },
  ],
  Customers: [
    { label: "Add Customer", view: "Add Customer", icon: Plus },
    { label: "Customer List", view: "Customers", icon: Users },
    { label: "Customer Statements", view: "Customer Statements", icon: FileText },
    { label: "Customer Transactions", view: "Customer Transactions", icon: CreditCard },
  ],
  Products: [
    { label: "Add Product", view: "Add Product", icon: Plus },
    { label: "Product List", view: "Products", icon: Package },
    { label: "Add Service", view: "Add Service", icon: Plus },
    { label: "Service List", view: "Services", icon: FileText },
    { label: "Categories", view: "Categories", icon: LayoutDashboard },
    { label: "Units of Measure", view: "Units of Measure", icon: Settings },
  ],
  Settings: [
    { label: "Business Settings", view: "Settings", icon: Settings },
    { label: "Staff & User Management", view: "Staff & User Management", icon: Users },
    { label: "Security & Audit Logs", view: "Security & Audit Logs", icon: ShieldCheck },
    { label: "Integrations", view: "Integrations", icon: Plug },
    { label: "Subscription Plan", view: "Subscription plan", icon: CreditCard },
    { label: "Payments", view: "Payments", icon: CreditCard },
    { label: "Record Payment", view: "Record Payment", icon: Plus },
    { label: "All Payments", view: "All Payments", icon: CreditCard },
    { label: "Outstanding Payments", view: "Outstanding Payments", icon: WalletCards },
    { label: "Payment Methods", view: "Payment Methods", icon: Settings },
    { label: "Adjustments", view: "Adjustments", icon: FileBarChart },
  ],
};

const colorNames = ["violet", "green", "pink", "blue"];
const statuses: StatusFilter[] = ["All", "Paid", "Pending", "Overdue", "Draft", "Void"];
const paymentMethodValues: Record<string, string> = {
  "M-Pesa": "mpesa",
  "Bank transfer": "bank_transfer",
  Cash: "cash",
  Card: "card",
  Cheque: "cheque",
  Other: "other",
};

function Avatar({ name, color }: { name: string; color: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
  return <span className={`avatar avatar-${color}`}>{initials}</span>;
}

function StatusBadge({ status }: { status: InvoiceStatus }) {
  return <span className={`status-pill status-${status.toLowerCase()}`}><span className="status-dot" />{status}</span>;
}

function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><FileText size={22} /></div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

function RevenueChart({ payments, currency }: { payments: Payment[]; currency: string }) {
  const data = useMemo(() => Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return {
      label: new Intl.DateTimeFormat("en", { month: "short" }).format(date),
      value: payments.filter((payment) => payment.currency === currency && payment.date.startsWith(key)).reduce((sum, payment) => sum + payment.amountCents, 0),
    };
  }), [payments, currency]);
  const max = Math.max(...data.map((point) => point.value), 1);
  const points = data.map((point, index) => ({
    ...point,
    x: 42 + (index * 618) / Math.max(data.length - 1, 1),
    y: 170 - (point.value / max) * 130,
  }));
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `${points[0].x},184 ${line} ${points.at(-1)?.x},184`;

  return (
    <div className="chart-wrap">
      <div className="chart-legend"><span><i /> Payments received</span><span className="chart-period"><CalendarDays size={14} /> Last 6 months <ChevronDown size={14} /></span></div>
      <svg className="revenue-chart" viewBox="0 0 700 220" role="img" aria-label="Revenue received over the last six months">
        <defs><linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6385ff" stopOpacity=".23" /><stop offset="100%" stopColor="#6385ff" stopOpacity="0" /></linearGradient></defs>
        {[40, 84, 128, 172].map((y, index) => <g key={y}><line x1="42" x2="660" y1={y} y2={y} className="chart-grid" /><text x="0" y={y + 4} className="chart-axis">{formatCompact(max * (3 - index) / 3, currency)}</text></g>)}
        <polygon points={area} fill="url(#revenue-fill)" />
        <polyline points={line} fill="none" className="chart-line" />
        {points.map((point) => <g key={point.label}><circle cx={point.x} cy={point.y} r="4" className="chart-point" /><text x={point.x} y="207" textAnchor="middle" className="chart-axis">{point.label}</text></g>)}
      </svg>
    </div>
  );
}

function formatCompact(cents: number, currency: string) {
  const amount = cents / 100;
  const suffix = amount >= 1_000_000 ? `${(amount / 1_000_000).toFixed(1)}m` : amount >= 10_000 ? `${Math.round(amount / 1000)}k` : Math.round(amount).toLocaleString();
  return `${currency} ${suffix}`;
}

function formatCurrencyTotals(entries: { amountCents: number; currency: string }[], fallbackCurrency: string) {
  const totals = new Map<string, number>();
  for (const entry of entries) totals.set(entry.currency, (totals.get(entry.currency) ?? 0) + entry.amountCents);
  if (totals.size === 0) return formatMoney(0, fallbackCurrency);
  return [...totals].map(([currency, amountCents]) => formatMoney(amountCents, currency)).join(" · ");
}

function formatCompactCurrencyTotals(entries: { amountCents: number; currency: string }[], fallbackCurrency: string) {
  const totals = new Map<string, number>();
  for (const entry of entries) totals.set(entry.currency, (totals.get(entry.currency) ?? 0) + entry.amountCents);
  if (totals.size === 0) totals.set(fallbackCurrency, 0);
  return [...totals].map(([currency, amountCents]) => new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(amountCents / 100)).join(" · ");
}

function App() {
  const [mode, setMode] = useState<AppMode>("checking");
  const [path, setPath] = useState(window.location.pathname);
  const [session, setSession] = useState<Session | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  const loadingTimer = useRef<number | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => {
    const savedSettings = readStorage("sip-settings", initialSettings);
    const savedLightMode = readStorage("sip-light-mode", savedSettings.lightMode);
    const savedColorTheme = readStorage("sip-color-theme", savedSettings.colorTheme ?? "emerald");
    const shouldMigrateTheme = !readStorage("sip-smart-pos-theme-migrated", false);
    const migrateLegacyDefaults = shouldMigrateTheme && !savedLightMode && savedColorTheme === "blue";
    return {
      ...savedSettings,
      lightMode: migrateLegacyDefaults ? true : savedLightMode,
      colorTheme: migrateLegacyDefaults ? "emerald" : savedColorTheme,
      invoiceLayout: savedSettings.invoiceLayout ?? "classic",
      logoUrl: savedSettings.logoUrl ?? null,
      letterheadUrl: savedSettings.letterheadUrl ?? null,
      letterheadMimeType: savedSettings.letterheadMimeType ?? null,
      signatureUrl: savedSettings.signatureUrl ?? null,
      signatureMimeType: savedSettings.signatureMimeType ?? null,
      stampUrl: savedSettings.stampUrl ?? null,
      stampMimeType: savedSettings.stampMimeType ?? null,
    };
  });
  const [customers, setCustomers] = useState<Customer[]>(() => readStorage("sip-customers", initialCustomers));
  const [products, setProducts] = useState<Product[]>(() => readStorage("sip-products", initialProducts));
  const [invoices, setInvoices] = useState<Invoice[]>(() => readStorage("sip-invoices", initialInvoices));
  const [payments, setPayments] = useState<Payment[]>(() => readStorage("sip-payments", initialPayments));
  const [quotations, setQuotations] = useState<Quotation[]>(() => readStorage("sip-quotations", []));
  const [view, setView] = useState<View>(() => protectedViews[window.location.pathname] ?? "Dashboard");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [customerToEdit, setCustomerToEdit] = useState<Customer | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [invoiceDialogSource, setInvoiceDialogSource] = useState<Invoice | null>(null);
  const [isEditingInvoice, setIsEditingInvoice] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [expandedMenus, setExpandedMenus] = useState<Set<View>>(() => new Set<View>(["Invoices"]));
  const [toast, setToast] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  function navigatePath(nextPath: string, replace = false) {
    if (window.location.pathname !== nextPath) {
      if (replace) window.history.replaceState(null, "", nextPath);
      else window.history.pushState(null, "", nextPath);
    }
    setPath(nextPath);
    setSidebarOpen(false);
  }

  useEffect(() => {
    const handlePopState = () => {
      const nextPath = window.location.pathname;
      setPath(nextPath);
      const nextView = protectedViews[nextPath];
      if (nextView) setView(nextView);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const nextView = protectedViews[path];
    if (nextView) setView(nextView);
    if ((mode === "auth" || mode === "unavailable") && path.startsWith("/dashboard")) {
      navigatePath("/login", true);
    } else if (mode === "server" && !path.startsWith("/dashboard")) {
      navigatePath("/dashboard", true);
    }
  }, [mode, path]);

  useEffect(() => {
    if (mode !== "server" || !path.startsWith("/dashboard")) return;
    const targetPath = dashboardPathForView(view);
    if (targetPath !== path) navigatePath(targetPath, true);
  }, [mode, view]);

  function showInvoiceLoading(message: string, duration: number | null = 550) {
    if (loadingTimer.current !== null) {
      window.clearTimeout(loadingTimer.current);
      loadingTimer.current = null;
    }
    setLoadingMessage(message);
    if (duration !== null) {
      loadingTimer.current = window.setTimeout(() => {
        setLoadingMessage(null);
        loadingTimer.current = null;
      }, duration);
    }
  }

  function hideInvoiceLoading() {
    if (loadingTimer.current !== null) window.clearTimeout(loadingTimer.current);
    loadingTimer.current = null;
    setLoadingMessage(null);
  }

  useEffect(() => () => {
    if (loadingTimer.current !== null) window.clearTimeout(loadingTimer.current);
  }, []);

  useEffect(() => {
    if (!readStorage("sip-smart-pos-theme-migrated", false)) {
      localStorage.setItem("sip-smart-pos-theme-migrated", JSON.stringify(true));
    }
  }, []);
  useEffect(() => {
    let active = true;
    apiRequest<Session | null>("/auth/me").then(async (currentSession) => {
      if (!active) return;
      if (!currentSession) {
        setIsPlatformAdmin(false);
        setMode("auth");
        return;
      }
      setWorkspaceLoading(true);
      try {
        const [workspace, platformAdmin] = await Promise.all([
          loadWorkspaceData(settings),
          apiRequest<{ isPlatformAdmin: boolean }>("/platform-admin/me"),
        ]);
        if (!active) return;
        setSession(currentSession);
        setIsPlatformAdmin(platformAdmin.isPlatformAdmin);
        setSettings(workspace.settings);
        setCustomers(workspace.customers);
        setProducts(workspace.products);
        setInvoices(workspace.invoices);
        setPayments(workspace.payments);
        setQuotations(workspace.quotations);
        setMode("server");
      } catch (error) {
        if (!active) return;
        setAuthNotice(error instanceof Error ? error.message : "Could not load your workspace.");
        setMode("unavailable");
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    }).catch((error: unknown) => {
      if (!active) return;
      setAuthNotice(error instanceof Error ? error.message : "The API server is not available.");
      setMode("unavailable");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (mode === "demo") localStorage.setItem("sip-settings", JSON.stringify(settings));
    if (mode === "server") {
      localStorage.setItem("sip-light-mode", JSON.stringify(settings.lightMode));
      localStorage.setItem("sip-color-theme", JSON.stringify(settings.colorTheme ?? "emerald"));
    }
  }, [mode, settings]);
  useEffect(() => { if (mode === "demo") localStorage.setItem("sip-customers", JSON.stringify(customers)); }, [mode, customers]);
  useEffect(() => { if (mode === "demo") localStorage.setItem("sip-products", JSON.stringify(products)); }, [mode, products]);
  useEffect(() => { if (mode === "demo") localStorage.setItem("sip-invoices", JSON.stringify(invoices)); }, [mode, invoices]);
  useEffect(() => { if (mode === "demo") localStorage.setItem("sip-payments", JSON.stringify(payments)); }, [mode, payments]);
  useEffect(() => { if (mode === "demo") localStorage.setItem("sip-quotations", JSON.stringify(quotations)); }, [mode, quotations]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectedInvoice = invoices.find((invoice) => invoice.id === selectedInvoiceId) ?? null;
  const userRole = session?.tenants.find((tenant) => tenant.id === session.activeTenantId)?.role ?? "";
  const invoiceStats = useMemo(() => invoices.reduce((stats, invoice) => {
    const status = getInvoiceStatus(invoice);
    if (!invoice.isDraft && !invoice.isVoid) {
      stats.total += 1;
      stats.billed += invoice.totalCents;
      stats.received += invoice.amountPaidCents;
      stats.outstanding += Math.max(0, invoice.totalCents - invoice.amountPaidCents);
    }
    if (status === "Overdue") stats.overdue += 1;
    return stats;
  }, { total: 0, billed: 0, received: 0, outstanding: 0, overdue: 0 }), [invoices]);

  const filteredInvoices = invoices.filter((invoice) => {
    const matchesSearch = `${invoice.number} ${invoice.customerName} ${invoice.customerEmail}`.toLowerCase().includes(search.toLowerCase());
    const status = getInvoiceStatus(invoice);
    const matchesPage = view === "All Invoices" ? true
      : view === "Draft Invoices" ? status === "Draft"
        : view === "Sent Invoices" ? !invoice.isDraft && !invoice.isVoid
        : view === "Outstanding Payments" ? status === "Pending" || status === "Overdue"
        : view === "Paid Invoices" ? status === "Paid"
          : view === "Unpaid Invoices" ? status === "Pending" || status === "Overdue"
            : view === "Overdue Invoices" ? status === "Overdue"
              : view === "Cancelled Invoices" ? status === "Void"
                : statusFilter === "All" || status === statusFilter;
    return matchesSearch && matchesPage;
  });
  const filteredCustomers = customers.filter((customer) => `${customer.name} ${customer.email} ${customer.company}`.toLowerCase().includes(search.toLowerCase()));
  const filteredProducts = products.filter((product) => (product.kind ?? "product") === "product"
    && `${product.name} ${product.code ?? ""} ${product.category} ${product.description}`.toLowerCase().includes(search.toLowerCase()));
  const filteredServices = products.filter((product) => product.kind === "service"
    && `${product.name} ${product.code ?? ""} ${product.category} ${product.description}`.toLowerCase().includes(search.toLowerCase()));
  const filteredPayments = payments.filter((payment) => `${payment.invoiceNumber} ${payment.customerName} ${payment.method} ${payment.reference}`.toLowerCase().includes(search.toLowerCase()));

  function showToast(message: string) {
    setToast(message);
  }

  async function activateSession(nextSession: Session) {
    setWorkspaceLoading(true);
    try {
      await apiRequest("/auth/tenant", {
        method: "POST",
        body: JSON.stringify({ tenantId: nextSession.activeTenantId }),
      });
      const [workspace, platformAdmin] = await Promise.all([
        loadWorkspaceData(settings),
        apiRequest<{ isPlatformAdmin: boolean }>("/platform-admin/me"),
      ]);
      setSession(nextSession);
      setIsPlatformAdmin(platformAdmin.isPlatformAdmin);
      setSettings(workspace.settings);
      setCustomers(workspace.customers);
      setProducts(workspace.products);
      setInvoices(workspace.invoices);
      setPayments(workspace.payments);
      setQuotations(workspace.quotations);
      setMode("server");
      setView("Dashboard");
      navigatePath("/dashboard", true);
      setDialog(null);
      setAuthNotice("");
    } finally {
      setWorkspaceLoading(false);
    }
  }

  async function refreshServerWorkspace() {
    if (mode !== "server") return;
    const workspace = await loadWorkspaceData(settings);
    setSettings(workspace.settings);
    setCustomers(workspace.customers);
    setProducts(workspace.products);
    setInvoices(workspace.invoices);
    setPayments(workspace.payments);
    setQuotations(workspace.quotations);
  }

  async function logout() {
    try {
      await apiRequest("/auth/logout", { method: "POST", body: "{}" });
      setSession(null);
      setIsPlatformAdmin(false);
      setDialog(null);
      setMode("auth");
      setAuthNotice("");
      setCustomers([]);
      setProducts([]);
      setInvoices([]);
      setPayments([]);
      setQuotations([]);
      setView("Dashboard");
      navigatePath("/", true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not sign out.");
    }
  }

  async function switchTenant(tenantId: string) {
    try {
      await apiRequest("/auth/tenant", { method: "POST", body: JSON.stringify({ tenantId }) });
      const selected = session?.tenants.find((tenant) => tenant.id === tenantId);
      if (session && selected) setSession({ ...session, activeTenantId: tenantId });
      await refreshServerWorkspace();
      setDialog(null);
      setView("Dashboard");
      showToast(`Switched to ${selected?.name ?? "business"}.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not switch businesses.");
    }
  }

  async function addBusiness(business: Session["tenants"][number]) {
    if (!session) return;
    const updatedSession = {
      ...session,
      activeTenantId: business.id,
      tenants: [...session.tenants, business],
    };
    setSession(updatedSession);
    const workspace = await loadWorkspaceData(settings);
    setSettings(workspace.settings);
    setCustomers(workspace.customers);
    setProducts(workspace.products);
    setInvoices(workspace.invoices);
    setPayments(workspace.payments);
    setQuotations(workspace.quotations);
    setDialog(null);
    setView("Dashboard");
    showToast(`${business.name} is ready.`);
  }

  function navigate(next: View, preserveSubmenu = false) {
    const submenuOwner = navigation.find((item) =>
      item.label !== next && submenuNavigation[item.label]?.some((child) => child.view === next && child.view !== item.label),
    )?.label;
    const menuToExpand = submenuOwner ?? (submenuNavigation[next] ? next : null);
    if (!preserveSubmenu && menuToExpand) {
      setExpandedMenus((current) => new Set(current).add(menuToExpand));
    }
    if (next !== view) showInvoiceLoading(`Opening ${next.toLowerCase()}…`);
    setView(next);
    setSearch("");
    setSidebarOpen(false);
  }

  function openQuickForm(next: View) {
    if (next === "Create Invoice") {
      openCreateInvoice();
      setSidebarOpen(false);
      return;
    }
    if (next === "Add Customer") {
      setCustomerToEdit(null);
      setDialog("customer");
    } else if (next === "Add Product") {
      setProductToEdit(null);
      setDialog("product");
    } else if (next === "Add Service") {
      setProductToEdit(null);
      setDialog("service");
    } else if (next === "Record Payment") {
      setDialog("payment");
    } else {
      navigate(next);
      return;
    }
    setSidebarOpen(false);
  }

  function restoreSampleWorkspace() {
    if (!window.confirm("Restore the sample workspace? Your current locally saved data will be replaced.")) return;
    setSettings(initialSettings);
    setCustomers(initialCustomers);
    setProducts(initialProducts);
    setInvoices(initialInvoices);
    setPayments(initialPayments);
    setQuotations([]);
    showToast("Sample workspace restored.");
  }

  function switchToAccount() {
    setAuthNotice("");
    setMode("auth");
  }

  async function saveInvoice(invoice: Invoice, newPhotos: File[] = [], removedPhotoIds: string[] = [], options: { keepOpen?: boolean } = {}) {
    const editing = isEditingInvoice && invoiceDialogSource?.id === invoice.id;
    if (mode === "server") {
      showInvoiceLoading(invoice.isDraft ? "Saving your draft…" : editing ? "Updating your invoice…" : "Generating your invoice…", null);
      let persistedInvoice: { id: string; invoiceNumber: string; status: string } | null = null;
      const issueAfterPhotos = !invoice.isDraft && (newPhotos.length > 0 || removedPhotoIds.length > 0);
      try {
        const saved = await apiRequest<{ id: string; invoiceNumber: string }>(
          editing ? `/invoices/${invoice.id}` : "/invoices",
          {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify({
            customerId: invoice.customerId,
            recipientName: invoice.customerName,
            recipientCompany: invoice.customerCompany ?? "",
            recipientEmail: invoice.customerEmail,
            recipientPhone: invoice.customerPhone ?? "",
            recipientAddress: invoice.customerAddress ?? "",
            saveCustomerToList: invoice.saveCustomerToList ?? false,
            issueDate: invoice.issueDate,
            dueDate: invoice.dueDate,
            currency: invoice.currency,
            taxRateBps: invoice.taxRateBps,
            templateId: invoice.templateId ?? null,
            templateConfig: invoice.templateConfig ?? null,
            notes: invoice.notes,
            terms: invoice.terms ?? "",
            issueNow: !invoice.isDraft && !issueAfterPhotos,
            items: invoice.items.map((item) => ({
              productId: item.productId ?? null,
              description: item.description,
              quantity: item.quantity,
              unit: item.unit ?? "unit",
              unitPriceCents: item.unitPriceCents,
              discountCents: item.discountCents ?? 0,
              taxRateBps: item.taxRateBps,
            })),
          }),
        });
        persistedInvoice = {
          ...saved,
          status: invoice.isDraft || issueAfterPhotos ? "draft" : "issued",
        };
        for (const photoId of removedPhotoIds) await removeInvoicePhoto(saved.id, photoId);
        for (const photo of newPhotos) await uploadInvoicePhoto(saved.id, photo);
        if ((editing && !invoice.isDraft) || issueAfterPhotos) {
          await apiRequest(`/invoices/${saved.id}/issue`, { method: "POST" });
          persistedInvoice.status = "issued";
        }
        await refreshServerWorkspace();
        if (options.keepOpen) {
          setInvoiceDialogSource({ ...invoice, id: saved.id, number: saved.invoiceNumber, isDraft: true });
          setIsEditingInvoice(true);
          showToast(editing ? "Draft changes saved." : "Draft saved. Continue editing or preview the design.");
          return;
        }
        if (view === "Create Invoice") setView("Invoices");
        if (invoice.isDraft) {
          setDialog(null);
          setInvoiceDialogSource(null);
          setIsEditingInvoice(false);
          showToast(editing ? "Draft invoice changes saved." : "Invoice saved as a draft.");
        } else {
          setSelectedInvoiceId(saved.id);
          setDialog("detail");
          setInvoiceDialogSource(null);
          setIsEditingInvoice(false);
          showToast(`${saved.invoiceNumber} issued. You can now create its delivery note.`);
        }
      } catch (error) {
        if (persistedInvoice?.status === "draft" && !editing) {
          setInvoiceDialogSource({ ...invoice, id: persistedInvoice.id, number: persistedInvoice.invoiceNumber, isDraft: true });
          setIsEditingInvoice(true);
        }
        showToast(error instanceof Error ? error.message : "Could not save this invoice.");
      } finally {
        hideInvoiceLoading();
      }
      return;
    }
    let savedInvoice = { ...invoice, saveCustomerToList: false };
    if (!invoice.customerId && invoice.saveCustomerToList) {
      if (!invoice.customerName.trim()) {
        showToast("Enter a recipient name before saving these details to the Customer List.");
        return;
      }
      const customer: Customer = {
        id: makeId("customer"),
        name: invoice.customerName,
        email: invoice.customerEmail,
        phone: invoice.customerPhone ?? "",
        company: invoice.customerCompany ?? "",
        address: invoice.customerAddress ?? "",
        initials: invoice.customerName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join(""),
        color: ["violet", "green", "pink", "blue"][Math.floor(Math.random() * 4)],
      };
      setCustomers((current) => [customer, ...current]);
      savedInvoice = { ...savedInvoice, customerId: customer.id };
    }
    setInvoices((current) => editing
      ? current.map((entry) => entry.id === invoice.id ? savedInvoice : entry)
      : [savedInvoice, ...current]);
    if (options.keepOpen) {
      setInvoiceDialogSource(savedInvoice);
      setIsEditingInvoice(true);
      showToast(editing ? "Draft changes saved." : "Draft saved. Continue editing or preview the design.");
      return;
    }
    if (view === "Create Invoice") setView("Invoices");
    if (!savedInvoice.isDraft) setSelectedInvoiceId(savedInvoice.id);
    setDialog(savedInvoice.isDraft ? null : "detail");
    setInvoiceDialogSource(null);
    setIsEditingInvoice(false);
    showToast(savedInvoice.isDraft ? (editing ? "Draft invoice changes saved." : "Invoice saved as a draft.") : `${savedInvoice.number} has been issued.`);
  }

  async function savePayment(payment: Payment, returnToPayments = false) {
    if (mode === "server") {
      try {
        const method = paymentMethodValues[payment.method];
        if (!method) throw new Error("Choose a supported payment method.");
        await apiRequest("/payments", {
          method: "POST",
          body: JSON.stringify({
            invoiceId: payment.invoiceId,
            amountCents: payment.amountCents,
            method,
            reference: payment.reference === "—" ? "" : payment.reference,
          }),
        });
        await refreshServerWorkspace();
        if (returnToPayments) navigate("Payments");
        else setDialog(null);
        showToast("Payment recorded and invoice balance updated.");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not record this payment.");
      }
      return;
    }
    setPayments((current) => [payment, ...current]);
    setInvoices((current) => current.map((invoice) => invoice.id === payment.invoiceId
      ? { ...invoice, amountPaidCents: Math.min(invoice.totalCents, invoice.amountPaidCents + payment.amountCents) }
      : invoice));
    if (returnToPayments) navigate("Payments");
    else setDialog(null);
    showToast("Payment recorded and invoice balance updated.");
  }

  async function downloadInvoicePdf(invoice: Invoice) {
    showInvoiceLoading("Preparing your invoice PDF…", null);
    try {
      await downloadPdf(`/invoices/${invoice.id}/pdf`, `${invoice.number}.pdf`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not download this invoice.");
    } finally {
      hideInvoiceLoading();
    }
  }

  async function sendInvoiceEmail(invoice: Invoice) {
    showInvoiceLoading("Sending your invoice email…", null);
    try {
      await apiRequest(`/invoices/${invoice.id}/email`, { method: "POST", body: "{}" });
      showToast(`${invoice.number} was emailed successfully.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not email this invoice.");
    } finally {
      hideInvoiceLoading();
    }
  }

  async function downloadQuotationPdf(quotation: Quotation) {
    showInvoiceLoading("Preparing your quotation PDF…", null);
    try {
      await downloadPdf(`/quotations/${quotation.id}/pdf`, `${quotation.number}.pdf`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not download this quotation.");
    } finally {
      hideInvoiceLoading();
    }
  }

  async function sendQuotationEmail(quotation: Quotation) {
    showInvoiceLoading("Sending your quotation email…", null);
    try {
      await apiRequest(`/quotations/${quotation.id}/email`, { method: "POST", body: "{}" });
      setQuotations((current) => current.map((entry) => entry.id === quotation.id ? { ...entry, status: "sent" } : entry));
      showToast(`${quotation.number} was emailed successfully.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not email this quotation.");
    } finally {
      hideInvoiceLoading();
    }
  }

  async function downloadDeliveryNotePdf(id: string, deliveryNumber: string) {
    showInvoiceLoading("Preparing your delivery note…", null);
    try {
      await downloadPdf(`/delivery-notes/${id}/pdf`, `${deliveryNumber}.pdf`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not download this delivery note.");
    } finally {
      hideInvoiceLoading();
    }
  }

  async function saveDeliveryNote(invoice: Invoice, input: DeliveryNoteInput) {
    const deliveryNote = await apiRequest<DeliveryNote>(`/invoices/${invoice.id}/delivery-note`, {
      method: "POST",
      body: JSON.stringify(input),
    });
    await refreshServerWorkspace();
    setDialog("detail");
    showToast(`${deliveryNote.deliveryNumber} created.`);
    await downloadDeliveryNotePdf(deliveryNote.id, deliveryNote.deliveryNumber);
  }

  async function downloadPaymentReceipt(payment: Payment) {
    showInvoiceLoading("Preparing your payment receipt…", null);
    try {
      await downloadPdf(`/payments/${payment.id}/receipt.pdf`, `receipt-${payment.id.slice(0, 8)}.pdf`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not download this receipt.");
    } finally {
      hideInvoiceLoading();
    }
  }

  async function downloadReport(report: "invoices" | "payments" | "outstanding" | "tax") {
    try {
      await downloadCsv(`/reports/exports/${report}`, `${report}-report.csv`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not export this report.");
    }
  }

  async function saveCustomer(customer: Customer, returnToCustomers = false) {
    const editingCustomer = customers.some((entry) => entry.id === customer.id);
    if (mode === "server") {
      try {
        await apiRequest(editingCustomer ? `/customers/${customer.id}` : "/customers", {
          method: editingCustomer ? "PATCH" : "POST",
          body: JSON.stringify({
            name: customer.name,
            email: customer.email,
            phone: customer.phone,
            company: customer.company,
            billingAddress: customer.address,
          }),
        });
        await refreshServerWorkspace();
        setCustomerToEdit(null);
        if (returnToCustomers) navigate("Customers");
        else setDialog(null);
        showToast(editingCustomer ? "Customer details updated." : "Customer added successfully.");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not add this customer.");
      }
      return;
    }
    setCustomers((current) => editingCustomer
      ? current.map((entry) => entry.id === customer.id ? customer : entry)
      : [customer, ...current]);
    setCustomerToEdit(null);
    if (returnToCustomers) navigate("Customers");
    else setDialog(null);
    showToast(editingCustomer ? "Customer details updated." : "Customer added successfully.");
  }

  async function archiveCustomer(customer: Customer) {
    if (!window.confirm(`Archive customer "${customer.name}"? Existing invoices and payments will be retained.`)) return;
    if (mode === "server") {
      try {
        await apiRequest(`/customers/${customer.id}`, { method: "DELETE" });
        await refreshServerWorkspace();
        showToast(`${customer.name} archived.`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not archive this customer.");
      }
      return;
    }
    setCustomers((current) => current.filter((entry) => entry.id !== customer.id));
    showToast(`${customer.name} archived.`);
  }

  async function saveProduct(product: Product, returnToProducts = false) {
    const editingProduct = products.some((entry) => entry.id === product.id);
    if (mode === "server") {
      try {
        await apiRequest(editingProduct ? `/products/${product.id}` : "/products", {
          method: editingProduct ? "PATCH" : "POST",
          body: JSON.stringify({
            name: product.name,
            description: product.description,
            category: product.category,
            kind: product.kind ?? "product",
            code: product.code ?? "",
            unitOfMeasure: product.unitOfMeasure ?? "unit",
            unitPriceCents: product.priceCents,
            taxRateBps: product.taxRateBps ?? null,
          }),
        });
        await refreshServerWorkspace();
        setProductToEdit(null);
        if (returnToProducts) navigate(product.kind === "service" ? "Services" : "Products");
        else setDialog(null);
        showToast(editingProduct
          ? `${product.kind === "service" ? "Service" : "Product"} updated.`
          : product.kind === "service" ? "Service added to your catalog." : "Product added to your catalog.");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not add this product.");
      }
      return;
    }
    setProducts((current) => editingProduct
      ? current.map((entry) => entry.id === product.id ? product : entry)
      : [product, ...current]);
    setProductToEdit(null);
    if (returnToProducts) navigate(product.kind === "service" ? "Services" : "Products");
    else setDialog(null);
    showToast(editingProduct
      ? `${product.kind === "service" ? "Service" : "Product"} updated.`
      : product.kind === "service" ? "Service added to your catalog." : "Product added to your catalog.");
  }

  async function archiveProduct(product: Product) {
    if (!window.confirm(`Archive ${product.kind === "service" ? "service" : "product"} "${product.name}"? It will no longer be available for new invoices.`)) return;
    if (mode === "server") {
      try {
        await apiRequest(`/products/${product.id}`, { method: "DELETE" });
        await refreshServerWorkspace();
        showToast(`${product.name} archived.`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not archive this catalog item.");
      }
      return;
    }
    setProducts((current) => current.filter((entry) => entry.id !== product.id));
    showToast(`${product.name} archived.`);
  }

  function openInvoice(invoice: Invoice) {
    setSelectedInvoiceId(invoice.id);
    setDialog("detail");
  }

  function createQuotation() {
    setDialog("quotation");
  }

  async function saveQuotation(quotation: Quotation) {
    if (mode === "server") {
      const saved = await apiRequest<{ quotationNumber: string }>("/quotations", {
        method: "POST",
        body: JSON.stringify({
          customerId: quotation.customerId,
          recipientName: quotation.customerName,
          recipientCompany: quotation.customerCompany ?? "",
          recipientEmail: quotation.customerEmail ?? "",
          recipientPhone: quotation.customerPhone ?? "",
          recipientAddress: quotation.customerAddress ?? "",
          saveCustomerToList: quotation.saveCustomerToList ?? false,
          issueDate: quotation.issueDate,
          expiryDate: quotation.expiryDate,
          currency: quotation.currency,
          taxRateBps: settings.taxRateBps,
          items: quotation.items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents,
          })),
        }),
      });
      await refreshServerWorkspace();
      setDialog(null);
      showToast(`${saved.quotationNumber} saved.`);
      return;
    }
    let savedQuotation = {
      ...quotation,
      number: `QUO-${new Date().getFullYear()}-${String(quotations.length + 1).padStart(3, "0")}`,
      saveCustomerToList: false,
    };
    if (!quotation.customerId && quotation.saveCustomerToList) {
      if (!quotation.customerName.trim()) throw new Error("Enter a recipient name before saving these details to the Customer List.");
      const customer: Customer = {
        id: makeId("customer"),
        name: quotation.customerName,
        email: quotation.customerEmail ?? "",
        phone: quotation.customerPhone ?? "",
        company: quotation.customerCompany ?? "",
        address: quotation.customerAddress ?? "",
        initials: quotation.customerName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join(""),
        color: ["violet", "green", "pink", "blue"][Math.floor(Math.random() * 4)],
      };
      setCustomers((current) => [customer, ...current]);
      savedQuotation = { ...savedQuotation, customerId: customer.id };
    }
    setQuotations((current) => [savedQuotation, ...current]);
    setDialog(null);
    showToast("Quotation saved.");
  }

  async function convertQuotation(quotation: Quotation) {
    if (mode === "server") {
      try {
        await apiRequest(`/quotations/${quotation.id}/convert`, { method: "POST", body: "{}" });
        await refreshServerWorkspace();
        showToast("Quotation converted to an invoice.");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not convert this quotation.");
      }
      return;
    }
    const invoice: Invoice = {
      id: makeId("invoice"),
      number: getInvoiceNumber(invoices),
      customerId: quotation.customerId,
      customerName: quotation.customerName,
      customerEmail: quotation.customerEmail ?? "",
      customerCompany: quotation.customerCompany,
      customerPhone: quotation.customerPhone,
      customerAddress: quotation.customerAddress,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: quotation.expiryDate,
      items: quotation.items,
      subtotalCents: quotation.subtotalCents,
      taxRateBps: settings.taxRateBps,
      taxCents: quotation.taxCents,
      totalCents: quotation.totalCents,
      amountPaidCents: 0,
      currency: quotation.currency,
      notes: `Converted from ${quotation.number}`,
      isDraft: false,
    };
    setInvoices((current) => [invoice, ...current]);
    setQuotations((current) => current.map((entry) => entry.id === quotation.id ? { ...entry, status: "converted" } : entry));
    showToast(`${quotation.number} converted to ${invoice.number}.`);
  }

  async function issueInvoice(invoice: Invoice) {
    if (mode === "server") {
      showInvoiceLoading("Issuing your invoice…", null);
      try {
        await apiRequest(`/invoices/${invoice.id}/issue`, { method: "POST", body: "{}" });
        await refreshServerWorkspace();
        setDialog("detail");
        showToast(`${invoice.number} has been issued.`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not issue this invoice.");
      } finally {
        hideInvoiceLoading();
      }
      return;
    }
    setInvoices((current) => current.map((entry) => entry.id === invoice.id ? { ...entry, isDraft: false } : entry));
    setDialog("detail");
    showToast(`${invoice.number} has been issued.`);
  }

  async function voidInvoice(invoice: Invoice) {
    const reason = window.prompt(`Why are you voiding ${invoice.number}?`);
    if (reason === null) return;
    if (reason.trim().length < 3) {
      showToast("Enter a reason of at least three characters.");
      return;
    }
    if (mode === "server") {
      try {
        await apiRequest(`/invoices/${invoice.id}/void`, { method: "POST", body: JSON.stringify({ reason }) });
        await refreshServerWorkspace();
        setDialog(null);
        showToast(`${invoice.number} has been voided.`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not void this invoice.");
      }
      return;
    }
    setInvoices((current) => current.map((entry) => entry.id === invoice.id ? { ...entry, isVoid: true } : entry));
    setDialog(null);
    showToast(`${invoice.number} has been voided.`);
  }

  function openInvoiceDesigner(source: Invoice | null, editing: boolean) {
    setInvoiceDialogSource(source);
    setIsEditingInvoice(editing);
    showInvoiceLoading("Opening invoice designer…");
    setDialog("invoice");
  }

  function openCreateInvoice() {
    setInvoiceDialogSource(null);
    setIsEditingInvoice(false);
    showInvoiceLoading("Opening invoice designer…");
    setDialog("invoice");
  }

  function searchWorkspace(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || !search.trim()) return;
    const query = search.trim().toLowerCase();
    const matches = (value: string) => value.toLowerCase().includes(query);
    if (invoices.some((invoice) => matches(`${invoice.number} ${invoice.customerName} ${invoice.customerEmail}`))) setView("Invoices");
    else if (customers.some((customer) => matches(`${customer.name} ${customer.company} ${customer.email}`))) setView("Customers");
    else if (products.some((product) => matches(`${product.name} ${product.category} ${product.description}`))) setView("Products");
    else if (payments.some((payment) => matches(`${payment.invoiceNumber} ${payment.customerName} ${payment.method} ${payment.reference}`))) setView("Payments");
    else {
      showToast("No matching invoices, customers, products or payments.");
      return;
    }
    setSidebarOpen(false);
  }

  const activeSubmenuOwner = navigation.find((item) =>
    submenuNavigation[item.label]?.some((child) => child.view === view) || item.label === view && submenuNavigation[item.label],
  );
  const activeSubmenu = activeSubmenuOwner ? submenuNavigation[activeSubmenuOwner.label] : undefined;
  const isProtectedPath = path.startsWith("/dashboard");
  const publicPage = publicPages[path] ?? "home";
  const authPage = authPageForPath(path, window.location.search);

  return (
    workspaceLoading
      || (mode === "checking" && isProtectedPath)
      || (mode === "server" && !isProtectedPath)
      ? <InvoiceLoadingScreen message={workspaceLoading ? "Loading your business…" : "Connecting to your workspace…"} />
      : authPage && (mode === "checking" || mode === "auth" || mode === "unavailable")
        ? <AuthPage key={path} page={authPage} onNavigate={navigatePath} onAuthenticated={activateSession} notice={mode === "unavailable" ? authNotice : undefined} />
        : mode === "checking" || mode === "auth" || mode === "unavailable"
          ? <PublicSite page={publicPage} onNavigate={navigatePath} />
        : <div className={`app-shell color-theme-${settings.colorTheme ?? "emerald"} ${settings.lightMode ? "light-mode" : ""}`}>
       {loadingMessage && <InvoiceLoadingScreen key={loadingMessage} message={loadingMessage} overlay />}
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside id="workspace-sidebar" className={`sidebar ${sidebarOpen ? "sidebar-open" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><span /></div>
          <div className="brand-copy"><strong>SMART INVOICE</strong><span>{mode === "server" ? "ADMIN PANEL" : "LOCAL DEMO"}</span></div>
          <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>
        <button className="workspace-switcher" onClick={() => session && session.tenants.length > 1 ? setDialog("workspace") : showToast("This workspace is your active business.")}>
          <div className="workspace-avatar">{settings.businessName.trim()[0]?.toUpperCase() ?? "B"}</div>
          <span className="workspace-copy">          <strong>{settings.businessName}</strong><small>{mode === "server" ? "Business workspace" : "Local demo"}</small></span>
          <ChevronDown size={15} className="workspace-chevron" />
        </button>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navigation.filter((item) => item.label !== "Platform admin" || isPlatformAdmin)
            .filter((item) => mode === "server" || ["Dashboard", "Invoices", "Invoice Designer", "Customers", "Products", "Reports", "Settings", "Smart tools"].includes(item.label))
            .filter((item) => !["Expenses", "Suppliers"].includes(item.label) || ["owner", "admin", "finance_manager", "accountant", "auditor"].includes(userRole))
            .filter((item) => item.label !== "Tax management" || mode !== "server" || ["owner", "admin", "finance_manager", "accountant", "sales_officer", "auditor"].includes(userRole))
            .map((item) => {
              const children = submenuNavigation[item.label]?.filter((child) => {
                if (item.label !== "Settings") return true;
                if (child.view === "Security & Audit Logs" && !["owner", "admin", "finance_manager", "accountant", "auditor"].includes(userRole)) return false;
                if (child.view === "Adjustments" || child.view === "Subscription plan") return mode === "server";
                if (child.view === "Staff & User Management" || child.view === "Integrations") return mode === "server";
                return mode === "server" || ["Settings", "Payments", "Record Payment", "All Payments", "Outstanding Payments", "Payment Methods"].includes(child.view);
              });
              const expanded = expandedMenus.has(item.label);
              const submenuId = `nav-submenu-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
              return <div className="nav-group" key={item.label}>
                <NavButton item={{ ...item, displayLabel: ({
                  Invoices: "Invoice Management",
                  Products: "Products & Services",
                  Reports: "Reports & Analytics",
                  "Tax management": "Tax Management",
                  "Smart tools": "AI Smart Tools",
                  Settings: "Settings",
                } as Partial<Record<View, string>>)[item.label] }} active={expanded || view === item.label || Boolean(children?.some((child) => child.view === view)) || (item.label === "Invoices" && ["Proformas", "Quotations", "Recurring"].includes(view)) || (item.label === "Invoice Designer" && dialog === "invoice")} hasChildren={Boolean(children)} submenuId={submenuId} expanded={expanded} onClick={() => {
                  if (children) {
                    setExpandedMenus((current) => {
                      const next = new Set(current);
                      if (expanded) next.delete(item.label);
                      else next.add(item.label);
                      return next;
                    });
                    if (view !== item.label) navigate(item.label, true);
                  } else if (item.label === "Invoice Designer") openCreateInvoice();
                  else navigate(item.label);
                }} badge={item.label === "Invoices" && invoiceStats.overdue > 0 ? String(invoiceStats.overdue) : undefined} />
                {children && <div id={submenuId} className={`nav-submenu-clip${expanded ? " is-expanded" : ""}`} aria-hidden={!expanded} inert={!expanded}>
                  <div className="nav-submenu">
                    {children.map((child) => {
                      const Icon = child.icon;
                      return <button type="button" className={`nav-item nav-subitem ${view === child.view ? "nav-subitem-active" : ""}`} key={child.label} title={child.label} onClick={() => openQuickForm(child.view)}>
                        <Icon size={16} strokeWidth={1.8} /><span>{child.label}</span>
                      </button>;
                    })}
                  </div>
                </div>}
              </div>;
            })}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item nav-item-logout" onClick={mode === "server" ? () => void logout() : switchToAccount} title="Logout"><LogOut size={18} strokeWidth={1.8} /><span>Logout</span></button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
            <button className="collapse-toggle icon-button" aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"} aria-controls="workspace-sidebar" aria-expanded={!sidebarCollapsed} onClick={() => setSidebarCollapsed((current) => !current)}>{sidebarCollapsed ? <Menu size={18} /> : <ChevronLeft size={17} />}</button>
            <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{view}</strong></div>
          </div>
          <div className="topbar-right">
            <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={searchWorkspace} placeholder={`Search ${searchScope(view)}…`} aria-label={`Search ${searchScope(view)}`} />{search && <button className="clear-search" onClick={() => setSearch("")} aria-label="Clear search"><X size={14} /></button>}<kbd>Enter</kbd></label>
            <button className="icon-button theme-toggle" aria-label={settings.lightMode ? "Switch to dark mode" : "Switch to light mode"} onClick={() => setSettings((current) => ({ ...current, lightMode: !current.lightMode }))}>{settings.lightMode ? <Sun size={18} /> : <Sun size={18} />}</button>
            <span className={`connection-badge ${mode === "server" ? "connection-live" : ""}`}><i />{mode === "server" ? "Connected" : "Local demo"}</span>
            <div className="notification-anchor">
              <button className="icon-button notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Bell size={18} /><i /></button>
              {notificationsOpen && (mode === "server"
                ? <NotificationCenter onClose={() => setNotificationsOpen(false)} />
                : <div className="notification-center"><header><span><Bell size={15} /> Notifications</span><button className="icon-button" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}><X size={15} /></button></header><p className="notification-empty">Notifications are available when connected to your business account.</p></div>)}
            </div>
            <Avatar name={session?.user.fullName ?? "Demo account"} color="blue" />
          </div>
        </header>

        <nav className="top-navigation" aria-label="Quick navigation">
          <div className="top-navigation-links">
            {quickNavigation.filter((item) => mode === "server" || ["Dashboard", "Invoice Management", "Customers", "Products", "Quotations", "Reports & Analytics", "Settings"].includes(item.label))
              .map((item) => <button key={item.view} className={`top-navigation-link ${view === item.view || (item.view === "Invoices" && ["Create Invoice", "All Invoices", "Draft Invoices", "Sent Invoices", "Paid Invoices", "Unpaid Invoices", "Overdue Invoices", "Cancelled Invoices", "Proformas", "Quotations", "Recurring"].includes(view)) || (item.view === "Customers" && ["Add Customer", "Edit Customer", "Customer Statements", "Customer Transactions"].includes(view)) || (item.view === "Products" && ["Add Product", "Add Service", "Services", "Categories", "Units of Measure"].includes(view)) || (item.view === "Settings" && ["Staff & User Management", "Security & Audit Logs", "Integrations", "Subscription plan", "Payments", "All Payments", "Record Payment", "Outstanding Payments", "Payment Methods", "Adjustments"].includes(view)) ? "top-navigation-link-active" : ""}`} onClick={() => navigate(item.view)}>{item.label}</button>)}
            {isPlatformAdmin && <button className={`top-navigation-link ${view === "Platform admin" ? "top-navigation-link-active" : ""}`} onClick={() => navigate("Platform admin")}>Platform admin</button>}
          </div>
        </nav>
        {activeSubmenu && activeSubmenuOwner && <nav className="top-subnavigation" aria-label={`${activeSubmenuOwner.label} sections`}>
          <div className="top-subnavigation-links">
            {activeSubmenu.filter((child) => {
              if (activeSubmenuOwner.label !== "Settings") return true;
              if (child.view === "Security & Audit Logs" && !["owner", "admin", "finance_manager", "accountant", "auditor"].includes(userRole)) return false;
              if (child.view === "Adjustments" || child.view === "Subscription plan") return mode === "server";
              if (child.view === "Staff & User Management" || child.view === "Integrations") return mode === "server";
              return mode === "server" || ["Settings", "Payments", "Record Payment", "All Payments", "Outstanding Payments", "Payment Methods"].includes(child.view);
            }).map((child) => {
              const active = view === child.view
                || child.view === "All Invoices" && view === "Invoices"
                || dialog === "invoice" && child.view === "Create Invoice"
                || dialog === "customer" && !customerToEdit && child.view === "Add Customer"
                || dialog === "product" && !productToEdit && child.view === "Add Product"
                || dialog === "service" && child.view === "Add Service"
                || dialog === "payment" && child.view === "Record Payment";
              return <button
                key={child.label}
                type="button"
                className={`top-subnavigation-link${active ? " top-subnavigation-link-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => openQuickForm(child.view)}
              >
                {child.label}
              </button>;
            })}
          </div>
        </nav>}

        <div className="content-area">
          {view === "Dashboard" && <Dashboard
            settings={settings} invoices={invoices} payments={payments} invoiceStats={invoiceStats} userName={session?.user.fullName ?? "Evans"}
            onNewInvoice={openCreateInvoice} onNewCustomer={() => openQuickForm("Add Customer")}
            onNewProduct={() => openQuickForm("Add Product")} onNewPayment={() => openQuickForm("Record Payment")}
            onViewInvoices={() => navigate("Invoices")} onOpenInvoice={openInvoice} onViewPayments={() => navigate("Payments")}
          />}
          {view === "Create Invoice" && <InvoiceDialog
            customers={customers}
            products={products}
            settings={settings}
            currency={settings.currency}
            taxRateBps={settings.taxRateBps}
            initialInvoice={invoiceDialogSource}
            isEditing={isEditingInvoice}
            invoiceNumber={isEditingInvoice && invoiceDialogSource ? invoiceDialogSource.number : mode === "server" ? "Automatically assigned on save" : getInvoiceNumber(invoices)}
            serverMode={mode === "server"}
            canManageAssets={mode !== "server" || userRole === "owner" || userRole === "admin"}
            onSettingsChange={setSettings}
            onDownloadPdf={downloadInvoicePdf}
            onClose={() => navigate("Invoices")}
            onManageBranding={() => navigate("Settings")}
            onSave={saveInvoice}
          />}
          {(view === "Invoices" || ["All Invoices", "Draft Invoices", "Sent Invoices", "Paid Invoices", "Unpaid Invoices", "Overdue Invoices", "Cancelled Invoices"].includes(view)) && <InvoicesPage
          invoices={filteredInvoices}
          totalCount={invoices.length}
          search={search}
          statusFilter={statusFilter}
          setStatusFilter={(filter) => {
            setStatusFilter(filter);
            if (view !== "Invoices") navigate("Invoices");
          }}
          onNew={openCreateInvoice}
          onOpen={openInvoice}
          title={view === "Invoices" || view === "All Invoices" ? "All Invoices" : view}
          showStatusFilters={view === "Invoices" || view === "All Invoices"}
          />}
          {view === "Customers" && <CustomersPage
            customers={filteredCustomers.map((customer) => ({ ...customer, invoiceCount: invoices.filter((invoice) => invoice.customerId === customer.id).length }))}
            totalCount={customers.length}
            search={search}
            onNew={() => openQuickForm("Add Customer")}
            onEdit={(customer) => {
              setCustomerToEdit(customer);
              setExpandedMenus((current) => new Set(current).add("Customers"));
              setDialog("customer");
            }}
            onArchive={(customer) => void archiveCustomer(customer)}
          />}
          {view === "Add Customer" && <RecordDialog key="customer-page" kind="customer" onClose={() => navigate("Customers")} onSave={(customer) => void saveCustomer(customer, true)} />}
          {view === "Edit Customer" && customerToEdit && <RecordDialog
            key={`customer-edit-${customerToEdit.id}`}
            kind="customer"
            initialCustomer={customerToEdit}
            onClose={() => { setCustomerToEdit(null); navigate("Customers"); }}
            onSave={(customer) => void saveCustomer(customer, true)}
          />}
          {view === "Customer Statements" && <CustomerStatementsPage customers={customers} invoices={invoices} payments={payments} currency={settings.currency} />}
          {view === "Customer Transactions" && <CustomerTransactionsPage customers={customers} invoices={invoices} payments={payments} />}
          {view === "Products" && <ProductsPage
            products={filteredProducts}
            totalCount={products.filter((product) => (product.kind ?? "product") === "product").length}
            currency={settings.currency}
            search={search}
            onNew={() => openQuickForm("Add Product")}
            itemKind="product"
            onEdit={(product) => { setProductToEdit(product); setDialog("product"); }}
            onArchive={(product) => void archiveProduct(product)}
          />}
          {view === "Add Product" && <RecordDialog key="product-page" kind="product" onClose={() => navigate("Products")} onSave={(product) => void saveProduct(product, true)} />}
          {view === "Services" && <ProductsPage
            products={filteredServices}
            totalCount={products.filter((product) => product.kind === "service").length}
            currency={settings.currency}
            search={search}
            onNew={() => openQuickForm("Add Service")}
            itemKind="service"
            onEdit={(product) => { setProductToEdit(product); setDialog("product"); }}
            onArchive={(product) => void archiveProduct(product)}
          />}
          {view === "Add Service" && <RecordDialog key="service-page" kind="service" onClose={() => navigate("Services")} onSave={(product) => void saveProduct(product, true)} />}
          {view === "Categories" && <CatalogCategoriesPage products={products} onAdd={() => openQuickForm("Add Product")} />}
          {view === "Units of Measure" && <UnitsOfMeasurePage products={products} onAdd={() => openQuickForm("Add Product")} />}
          {(view === "Payments" || view === "All Payments") && <PaymentsPage payments={filteredPayments} totalCount={payments.length} currency={settings.currency} search={search} onNew={() => openQuickForm("Record Payment")} onOpenInvoice={(payment) => {
            const invoice = invoices.find((entry) => entry.id === payment.invoiceId);
            if (invoice) openInvoice(invoice);
          }} title={view === "All Payments" ? "All payments" : "Payment history"} />}
          {view === "Record Payment" && <PaymentDialog key="payment-page" invoices={invoices} currency={settings.currency} onClose={() => navigate("Payments")} onSave={(payment) => void savePayment(payment, true)} />}
          {view === "Outstanding Payments" && <OutstandingPaymentsPage invoices={filteredInvoices} currency={settings.currency} onOpen={openInvoice} />}
          {view === "Payment Methods" && <PaymentMethodsPage />}
          {view === "Expenses" && mode === "server" && <ExpensesPage currency={settings.currency} canWrite={["owner", "admin", "finance_manager", "accountant"].includes(userRole)} />}
          {view === "Suppliers" && mode === "server" && <SuppliersPage canWrite={["owner", "admin", "finance_manager", "accountant"].includes(userRole)} />}
          {view === "Adjustments" && mode === "server" && <AdjustmentNotesPage invoices={invoices} currency={settings.currency} canWrite={["owner", "admin", "finance_manager", "accountant", "sales_officer"].includes(session?.tenants.find((tenant) => tenant.id === session.activeTenantId)?.role ?? "")} onChanged={refreshServerWorkspace} />}
          {view === "Proformas" && mode === "server" && <ProformasPage customers={customers} products={products} currency={settings.currency} taxRateBps={settings.taxRateBps} canWrite={["owner", "admin", "finance_manager", "accountant", "sales_officer"].includes(session?.tenants.find((tenant) => tenant.id === session.activeTenantId)?.role ?? "")} onChanged={refreshServerWorkspace} />}
          {view === "Quotations" && <QuotationsPage quotations={quotations} serverMode={mode === "server"} onCreate={createQuotation} onConvert={convertQuotation} onDownload={(quotation) => void downloadQuotationPdf(quotation)} onSendEmail={(quotation) => void sendQuotationEmail(quotation)} />}
          {view === "Recurring" && mode === "server" && <RecurringInvoicesPage customers={customers} products={products} currency={settings.currency} taxRateBps={settings.taxRateBps} />}
          {view === "Reports" && <ReportsPage invoices={invoices} payments={payments} currency={settings.currency} onExport={mode === "server" ? (report) => void downloadReport(report) : undefined} />}
          {view === "Subscription plan" && mode === "server" && <SubscriptionPanel />}
          {view === "Subscription plan" && mode !== "server" && <DemoSubscriptionPanel onSignIn={switchToAccount} />}
          {view === "Notifications" && mode === "server" && <NotificationCenter fullPage />}
          {view === "Tax management" && mode === "server" && <TaxManagementPage />}
          {view === "Smart tools" && <SmartToolsPage invoices={invoices} payments={payments} currency={settings.currency} onInvoices={() => navigate("Invoices")} />}
          {view === "Security & Audit Logs" && mode === "server" && ["owner", "admin", "finance_manager", "accountant", "auditor"].includes(userRole) && <SecurityAuditPage email={session?.user.email ?? ""} />}
          {view === "Integrations" && mode === "server" && <IntegrationsPage />}
          {view === "Staff & User Management" && mode === "server" && <><PageHeader eyebrow="PEOPLE & LOCATIONS" title="Staff & User Management" description="Manage business branches and workspace users. Only a business Admin can create accounts." /><BusinessAdministration businessRole={userRole} /></>}
          {view === "Platform admin" && isPlatformAdmin && <PlatformAdminPage />}
          {view === "Settings" && <SettingsPage settings={settings} serverMode={mode === "server"} userEmail={session?.user.email ?? ""} userRole={userRole} onChange={setSettings} onSave={async () => {
            if (settings.logoUrl && (![settings.businessName, settings.email, settings.phone, settings.address].every((value) => value.trim())
              || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email))) {
              showToast("Complete the business name, valid email, phone number, and address before using a logo.");
              return;
            }
            try {
              await updateBusinessSettings(settings);
              await refreshServerWorkspace();
              showToast("Business settings saved.");
            } catch (error) {
              showToast(error instanceof Error ? error.message : "Could not save your settings.");
            }
          }} onReset={restoreSampleWorkspace} />}
        </div>
      </main>

      {dialog === "invoice" && <InvoiceDialog customers={customers} products={products} settings={settings} initialInvoice={invoiceDialogSource} isEditing={isEditingInvoice} currency={settings.currency} taxRateBps={settings.taxRateBps} invoiceNumber={isEditingInvoice && invoiceDialogSource ? invoiceDialogSource.number : mode === "server" ? "Automatically assigned on save" : getInvoiceNumber(invoices)} serverMode={mode === "server"} canManageAssets={mode !== "server" || userRole === "owner" || userRole === "admin"} onSettingsChange={setSettings} onDownloadPdf={downloadInvoicePdf} onClose={() => { setDialog(null); setInvoiceDialogSource(null); setIsEditingInvoice(false); }} onManageBranding={() => { setDialog(null); setInvoiceDialogSource(null); setIsEditingInvoice(false); navigate("Settings"); }} onSave={saveInvoice} />}
      {dialog === "customer" && <RecordDialog key={customerToEdit?.id ?? "new-customer"} kind="customer" initialCustomer={customerToEdit ?? undefined} onClose={() => { setDialog(null); setCustomerToEdit(null); }} onSave={saveCustomer} />}
      {(dialog === "product" || dialog === "service") && <RecordDialog
        key={productToEdit?.id ?? `new-${dialog}`}
        kind={productToEdit?.kind === "service" || dialog === "service" ? "service" : "product"}
        initialProduct={productToEdit ?? undefined}
        onClose={() => { setDialog(null); setProductToEdit(null); }}
        onSave={saveProduct}
      />}
      {dialog === "payment" && <PaymentDialog invoices={invoices} currency={settings.currency} onClose={() => setDialog(null)} onSave={savePayment} />}
      {dialog === "detail" && selectedInvoice && <InvoiceDetail invoice={selectedInvoice} settings={settings} payments={payments} serverMode={mode === "server"} canWriteInvoices={mode !== "server" || ["owner", "admin", "finance_manager", "accountant", "sales_officer"].includes(session?.tenants.find((tenant) => tenant.id === session.activeTenantId)?.role ?? "")} onClose={() => setDialog(null)} onEditDraft={() => openInvoiceDesigner(selectedInvoice, true)} onDuplicate={() => openInvoiceDesigner(selectedInvoice, false)} onRecordPayment={() => setDialog("payment")} onIssue={() => void issueInvoice(selectedInvoice)} onVoid={() => void voidInvoice(selectedInvoice)} onCreateDeliveryNote={() => setDialog("delivery-note")} onDownloadDeliveryNote={() => selectedInvoice.deliveryNoteId && selectedInvoice.deliveryNoteNumber && void downloadDeliveryNotePdf(selectedInvoice.deliveryNoteId, selectedInvoice.deliveryNoteNumber)} onDownloadInvoice={() => void downloadInvoicePdf(selectedInvoice)} onSendEmail={() => void sendInvoiceEmail(selectedInvoice)} onDownloadReceipt={(payment) => void downloadPaymentReceipt(payment)} />}
      {dialog === "delivery-note" && selectedInvoice && <DeliveryNoteDialog invoice={selectedInvoice} onClose={() => setDialog("detail")} onSave={(input) => saveDeliveryNote(selectedInvoice, input)} />}
      {dialog === "quotation" && <QuotationDialog customers={customers} products={products} currency={settings.currency} taxRateBps={settings.taxRateBps} onClose={() => setDialog(null)} onSave={saveQuotation} />}
      {dialog === "workspace" && session && <Modal title="Your businesses" subtitle="Each business has its own private records." onClose={() => setDialog(null)}><div className="workspace-options">{session.tenants.map((tenant) => <button key={tenant.id} className={`workspace-option ${tenant.id === session.activeTenantId ? "workspace-option-active" : ""}`} onClick={() => void switchTenant(tenant.id)}><span className="workspace-avatar">{tenant.name[0]?.toUpperCase()}</span><span><strong>{tenant.name}</strong><small>{tenant.role} · {tenant.currency}</small></span>{tenant.id === session.activeTenantId && <Check size={17} />}</button>)}<button className="button button-secondary add-business-button" onClick={() => setDialog("add-business")}><Plus size={16} /> Add another business</button></div></Modal>}
      {dialog === "add-business" && <BusinessDialog onClose={() => setDialog(null)} onCreated={addBusiness} />}
      {toast && <div className="toast" role="status"><span className="toast-check"><Check size={15} /></span>{toast}<button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast("")}><X size={15} /></button></div>}
    </div>
  );
}

function NavButton({ item, active, onClick, badge, hasChildren = false, submenuId, expanded = false }: { item: { label: View; icon: typeof LayoutDashboard; displayLabel?: string }; active: boolean; onClick: () => void; badge?: string; hasChildren?: boolean; submenuId?: string; expanded?: boolean }) {
  const Icon = item.icon;
  const label = item.displayLabel ?? item.label;
  return <button className={`nav-item ${active ? "nav-item-active" : ""}`} onClick={onClick} title={label} aria-expanded={hasChildren ? expanded : undefined} aria-controls={hasChildren ? submenuId : undefined}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{badge && <small>{badge}</small>}{hasChildren && <ChevronDown className={`nav-expand-icon ${expanded ? "nav-expand-open" : ""}`} size={14} />}</button>;
}

function DemoSubscriptionPanel({ onSignIn }: { onSignIn: () => void }) {
  return <>
    <PageHeader eyebrow="PLANS & BILLING" title="Subscription Plan" description="Review the plan options and billing status for your business workspace." />
    <section className="panel settings-section demo-subscription-panel">
      <div className="panel-heading">
        <div><h2>Sign in to view your subscription</h2><p>The local demo uses sample records and is not connected to a business account or billing plan.</p></div>
        <span className="settings-section-icon"><CreditCard size={17} /></span>
      </div>
      <p className="settings-note">Your current plan, invoice and user limits, billing status, and administrator exemption are shown after you sign in to a real workspace.</p>
      <button className="button button-primary" onClick={onSignIn}>Sign in to your business</button>
    </section>
  </>;
}

function searchScope(view: View) {
  if (view === "Dashboard") return "anything";
  if (view === "Invoices") return "invoices";
  if (view === "Customers") return "customers";
  if (view === "Products") return "products";
  if (view === "Payments") return "payments";
  if (view === "Recurring") return "recurring invoices";
  return "workspace";
}

type DashboardProps = {
  settings: AppSettings;
  invoices: Invoice[];
  payments: Payment[];
  invoiceStats: { total: number; billed: number; received: number; outstanding: number; overdue: number };
  userName: string;
  onNewInvoice: () => void;
  onNewCustomer: () => void;
  onNewProduct: () => void;
  onNewPayment: () => void;
  onViewInvoices: () => void;
  onOpenInvoice: (invoice: Invoice) => void;
  onViewPayments: () => void;
};

function Dashboard({ settings, invoices, payments, invoiceStats, userName, onNewInvoice, onNewCustomer, onNewProduct, onNewPayment, onViewInvoices, onOpenInvoice, onViewPayments }: DashboardProps) {
  const issuedInvoices = invoices.filter((invoice) => !invoice.isDraft && !invoice.isVoid);
  const invoiceTotals = issuedInvoices.map((invoice) => ({ amountCents: invoice.totalCents, currency: invoice.currency }));
  const receivedTotals = payments.map((payment) => ({ amountCents: payment.amountCents, currency: payment.currency }));
  const outstandingTotals = issuedInvoices.map((invoice) => ({
    amountCents: Math.max(0, invoice.totalCents - invoice.amountPaidCents),
    currency: invoice.currency,
  }));
  const recentInvoices = [...invoices].filter((invoice) => !invoice.isDraft && !invoice.isVoid).sort((a, b) => b.issueDate.localeCompare(a.issueDate)).slice(0, 5);
  const paidCount = invoices.filter((invoice) => getInvoiceStatus(invoice) === "Paid").length;
  const pendingCount = invoices.filter((invoice) => getInvoiceStatus(invoice) === "Pending").length;
  const paidPercent = invoiceStats.total ? Math.round((paidCount / invoiceStats.total) * 100) : 0;
  const month = new Intl.DateTimeFormat("en", { month: "long" }).format(new Date());
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return <>
    <div className="page-heading dashboard-heading">
      <div><div className="eyebrow"><span className="live-dot" /> YOUR BUSINESS AT A GLANCE</div><h1>{greeting}, {userName.split(/\s+/)[0]} <span className="wave">✦</span></h1><p>Here’s what’s happening with your business today.</p></div>
      <div className="heading-actions"><button className="button button-quiet date-button"><CalendarDays size={16} /> {month} {new Date().getFullYear()} <ChevronDown size={15} /></button><button className="button button-primary" onClick={onNewInvoice}><Plus size={17} /> Create invoice</button></div>
    </div>
    <section className="stats-grid" aria-label="Business overview">
      <StatCard label="Total invoiced" value={formatCompactCurrencyTotals(invoiceTotals, settings.currency)} accessibleValue={formatCurrencyTotals(invoiceTotals, settings.currency)} change="Across all issued invoices" icon={FileText} tone="blue" />
      <StatCard label="Amount received" value={formatCompactCurrencyTotals(receivedTotals, settings.currency)} accessibleValue={formatCurrencyTotals(receivedTotals, settings.currency)} change="Payments recorded" icon={ArrowDownLeft} tone="green" />
      <StatCard label="Outstanding" value={formatCompactCurrencyTotals(outstandingTotals, settings.currency)} accessibleValue={formatCurrencyTotals(outstandingTotals, settings.currency)} change={`${invoiceStats.overdue} overdue invoice${invoiceStats.overdue === 1 ? "" : "s"}`} icon={WalletCards} tone="orange" />
      <StatCard label="Invoices issued" value={invoiceStats.total.toString().padStart(2, "0")} change={`${paidCount} paid · ${pendingCount} pending`} icon={FileBarChart} tone="purple" />
    </section>
    <section className="dashboard-grid">
      <div className="panel revenue-panel">
        <div className="panel-heading"><div><h2>Revenue overview</h2><p>Payments received over time</p></div><button className="icon-button panel-more" aria-label="Revenue chart options"><MoreHorizontal size={20} /></button></div>
        <RevenueChart payments={payments} currency={settings.currency} />
      </div>
      <div className="panel invoice-health-panel">
        <div className="panel-heading"><div><h2>Invoice health</h2><p>Here’s how you’re tracking</p></div><button className="icon-button panel-more" aria-label="Invoice health options"><MoreHorizontal size={20} /></button></div>
        <div className="health-total"><strong>{invoiceStats.total}</strong><span>total invoices</span></div>
        <div className="health-bar"><span style={{ width: `${paidPercent}%` }} /><i style={{ width: `${Math.min(35, Math.max(0, (pendingCount / Math.max(invoiceStats.total, 1)) * 100))}%` }} /></div>
        <div className="health-legend">
          <div><span className="legend-dot green-dot" /><span>Paid</span><strong>{paidCount}</strong></div>
          <div><span className="legend-dot yellow-dot" /><span>Pending</span><strong>{pendingCount}</strong></div>
          <div><span className="legend-dot red-dot" /><span>Overdue</span><strong>{invoiceStats.overdue}</strong></div>
          <div><span className="legend-dot blue-dot" /><span>Drafts</span><strong>{invoices.filter((invoice) => invoice.isDraft).length}</strong></div>
        </div>
      </div>
    </section>
    <section className="dashboard-grid lower-grid">
      <div className="panel recent-panel">
        <div className="panel-heading"><div><h2>Recent invoices <span className="count-chip">{recentInvoices.length}</span></h2><p>Keep an eye on your latest activity</p></div><button className="text-button" onClick={onViewInvoices}>View all <ArrowRight size={15} /></button></div>
        <InvoiceTable invoices={recentInvoices} onOpen={onOpenInvoice} compact />
      </div>
      <div className="panel activity-panel">
        <div className="panel-heading"><div><h2>Recent activity</h2><p>Your latest payment updates</p></div><button className="icon-button panel-more" aria-label="Activity options"><MoreHorizontal size={20} /></button></div>
        {payments.length === 0 ? <div className="activity-empty">Payment activity will appear here.</div> : <div className="activity-list">
          {[...payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map((payment) => <button key={payment.id} className="activity-item" onClick={onViewPayments}><span className="activity-icon"><ArrowDownLeft size={16} /></span><span className="activity-copy"><strong>Payment received</strong><small>{payment.customerName} · {formatDate(payment.date)}</small></span><strong className="activity-amount">+{formatMoney(payment.amountCents, payment.currency)}</strong></button>)}
        </div>}
      </div>
    </section>
    <section className="quick-actions">
      <div><span className="quick-label">QUICK ACTIONS</span><h2>A little shortcut goes a long way.</h2></div>
      <button onClick={onNewInvoice}><span className="quick-icon quick-blue"><FilePlus2 size={18} /></span><span><strong>Create invoice</strong><small>Bill a customer</small></span><ArrowRight size={15} /></button>
      <button onClick={onNewCustomer}><span className="quick-icon quick-violet"><Users size={18} /></span><span><strong>Add customer</strong><small>Grow your contacts</small></span><ArrowRight size={15} /></button>
      <button onClick={onNewProduct}><span className="quick-icon quick-green"><Package size={18} /></span><span><strong>Add a product</strong><small>Update your catalog</small></span><ArrowRight size={15} /></button>
      <button onClick={onNewPayment}><span className="quick-icon quick-orange"><CreditCard size={18} /></span><span><strong>Record payment</strong><small>Log a transaction</small></span><ArrowRight size={15} /></button>
    </section>
  </>;
}

function StatCard({ label, value, accessibleValue, change, icon: Icon, tone }: { label: string; value: string; accessibleValue?: string; change: string; icon: typeof FileText; tone: string }) {
  return <article className="stat-card" aria-label={`${label}: ${accessibleValue ?? value}`}><div className="stat-top"><span>{label}</span><span className={`stat-icon stat-${tone}`}><Icon size={17} /></span></div><strong className="stat-value" title={accessibleValue}>{value}</strong><div className="stat-change"><span className={`change-arrow ${tone === "orange" ? "change-warning" : ""}`}><ArrowUpRight size={13} /></span>{change}</div></article>;
}

function InvoicesPage({ invoices, totalCount, search, statusFilter, setStatusFilter, onNew, onOpen, title, showStatusFilters }: {
  invoices: Invoice[]; totalCount: number; search: string; statusFilter: StatusFilter; setStatusFilter: (filter: StatusFilter) => void; onNew: () => void; onOpen: (invoice: Invoice) => void; title: string; showStatusFilters: boolean;
}) {
  return <>
    <PageHeader eyebrow="BILLING" title={title} description={showStatusFilters ? "Create, track and manage invoices, proformas, quotations, adjustments and recurring billing." : `Review ${title.toLowerCase()} and open a record to manage it.`} action={<button className="button button-primary" onClick={onNew}><Plus size={17} /> New invoice</button>} />
    <div className="panel listing-panel">
      <div className="list-toolbar">{showStatusFilters && <div className="filter-tabs" role="group" aria-label="Filter invoices by status">{statuses.map((status) => <button key={status} className={statusFilter === status ? "filter-tab active" : "filter-tab"} onClick={() => setStatusFilter(status)}>{status}{status === "All" && <span>{totalCount}</span>}</button>)}</div>}<button className="button button-quiet export-button" onClick={() => window.print()}><ArrowDownLeft size={15} /> Export / print</button></div>
      {invoices.length === 0 ? <EmptyState title={search ? "No invoices found" : "No invoices in this view"} description={search ? "Try a different search or status filter." : "Create your first invoice and it’ll show up here."} action={!search && <button className="button button-primary" onClick={onNew}><Plus size={16} /> Create invoice</button>} /> : <InvoiceTable invoices={invoices} onOpen={onOpen} />}
      <div className="table-footer"><span>Showing <strong>{invoices.length ? 1 : 0}–{invoices.length}</strong> of <strong>{invoices.length}</strong> invoices</span><div><button className="icon-button" aria-label="Previous page" disabled><ChevronLeft size={16} /></button><button className="icon-button" aria-label="Next page" disabled><ChevronRight size={16} /></button></div></div>
    </div>
  </>;
}

function InvoiceTable({ invoices, onOpen, compact = false }: { invoices: Invoice[]; onOpen: (invoice: Invoice) => void; compact?: boolean }) {
  return <div className={`table-scroll ${compact ? "compact-table" : ""}`}><table className="data-table">
    <thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>ISSUED</th><th>DUE DATE</th><th>AMOUNT</th><th>STATUS</th><th><span className="sr-only">Actions</span></th></tr></thead>
    <tbody>{invoices.map((invoice) => <tr key={invoice.id} onClick={() => onOpen(invoice)}>
      <td><button className="table-primary-link" onClick={(event) => { event.stopPropagation(); onOpen(invoice); }}>{invoice.number}</button></td>
      <td><div className="customer-cell"><Avatar name={invoice.customerName || "Walk-in Customer"} color={colorNames[invoice.customerName.length % colorNames.length]} /><span><strong>{invoice.customerName || "Walk-in Customer"}</strong><small>{invoice.customerEmail}</small></span></div></td>
      <td>{formatDate(invoice.issueDate)}</td><td>{formatDate(invoice.dueDate)}</td><td><strong className="amount-cell">{formatMoney(invoice.totalCents, invoice.currency)}</strong></td>
      <td><StatusBadge status={getInvoiceStatus(invoice)} /></td><td><button className="icon-button row-more" aria-label={`Open ${invoice.number}`} onClick={(event) => { event.stopPropagation(); onOpen(invoice); }}><MoreHorizontal size={18} /></button></td>
    </tr>)}</tbody>
  </table></div>;
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action && <div className="heading-actions">{action}</div>}</div>;
}

function CustomersPage({ customers, totalCount, search, onNew, onEdit, onArchive }: {
  customers: Customer[];
  totalCount: number;
  search: string;
  onNew: () => void;
  onEdit: (customer: Customer) => void;
  onArchive: (customer: Customer) => void;
}) {
  return <>
    <PageHeader eyebrow="YOUR CONTACTS" title="Customers" description="A home for the people and businesses you work with." action={<button className="button button-primary" onClick={onNew}><Plus size={17} /> Add customer</button>} />
    <div className="panel listing-panel">
      <div className="list-toolbar simple-toolbar"><div><strong>{totalCount} customers</strong><span> · Keep your client details close at hand.</span></div><span className="toolbar-note"><Users size={15} /> Customer directory</span></div>
      {customers.length === 0 ? <EmptyState title="No customers found" description={search ? "Try a different search." : "Add a customer to get started."} action={!search && <button className="button button-primary" onClick={onNew}><Plus size={16} /> Add customer</button>} /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>CUSTOMER</th><th>COMPANY</th><th>PHONE</th><th>LOCATION</th><th>INVOICES</th><th>ACTIONS</th></tr></thead><tbody>
        {customers.map((customer) => <tr key={customer.id}><td><div className="customer-cell"><Avatar name={customer.name} color={customer.color} /><span><strong>{customer.name}</strong><small>{customer.email}</small></span></div></td><td>{customer.company || "—"}</td><td>{customer.phone || "—"}</td><td>{customer.address || "—"}</td><td><span className="count-chip">{customer.invoiceCount ?? "—"}</span></td><td><div className="record-row-actions"><button type="button" className="button button-quiet" onClick={() => onEdit(customer)}>Edit</button><button type="button" className="button button-danger-outline" onClick={() => onArchive(customer)}>Archive</button></div></td></tr>)}
      </tbody></table></div>}
      <div className="table-footer"><span>Showing <strong>{customers.length}</strong> of <strong>{totalCount}</strong> customers</span></div>
    </div>
  </>;
}

function CustomerStatementsPage({ customers, invoices, payments, currency }: { customers: Customer[]; invoices: Invoice[]; payments: Payment[]; currency: string }) {
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const customer = customers.find((entry) => entry.id === customerId);
  const issuedInvoices = invoices.filter((invoice) => invoice.customerId === customer?.id && !invoice.isDraft && !invoice.isVoid);
  const invoiceIds = new Set(issuedInvoices.map((invoice) => invoice.id));
  const customerPayments = payments.filter((payment) => invoiceIds.has(payment.invoiceId));
  const totalBilled = formatCurrencyTotals(issuedInvoices.map((invoice) => ({ amountCents: invoice.totalCents, currency: invoice.currency })), currency);
  const totalPaid = formatCurrencyTotals(customerPayments.map((payment) => ({ amountCents: payment.amountCents, currency: payment.currency })), currency);
  const balanceDue = formatCurrencyTotals(issuedInvoices.map((invoice) => ({
    amountCents: Math.max(0, invoice.totalCents - invoice.amountPaidCents - (invoice.creditedCents ?? 0)),
    currency: invoice.currency,
  })), currency);

  return <>
    <PageHeader eyebrow="CUSTOMER ACCOUNT" title="Customer statements" description="Review invoices, payments, and the remaining balance for a selected customer." action={<button className="button button-secondary" disabled={!customer} onClick={() => window.print()}><ArrowDownLeft size={15} /> Print statement</button>} />
    <div className="panel listing-panel">
      <label className="field customer-statement-select"><span>Customer</span><select value={customer?.id ?? ""} onChange={(event) => setCustomerId(event.target.value)} disabled={customers.length === 0}>
        {customers.length === 0 && <option value="">No customers available</option>}
        {customers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.company ? ` · ${entry.company}` : ""}</option>)}
      </select></label>
      {!customer ? <EmptyState title="No customers available" description="Add a customer before generating a statement." /> : <>
        <div className="mini-stats-row">
          <div className="panel mini-stat"><span>Total invoiced</span><strong>{totalBilled}</strong></div>
          <div className="panel mini-stat"><span>Payments received</span><strong>{totalPaid}</strong></div>
          <div className="panel mini-stat"><span>Balance due</span><strong>{balanceDue}</strong></div>
        </div>
        <CustomerLedger customer={customer} invoices={issuedInvoices} payments={customerPayments} />
      </>}
    </div>
  </>;
}

function CustomerTransactionsPage({ customers, invoices, payments }: { customers: Customer[]; invoices: Invoice[]; payments: Payment[] }) {
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const customer = customers.find((entry) => entry.id === customerId);
  const issuedInvoices = invoices.filter((invoice) => invoice.customerId === customer?.id && !invoice.isDraft && !invoice.isVoid);
  const invoiceIds = new Set(issuedInvoices.map((invoice) => invoice.id));
  const customerPayments = payments.filter((payment) => invoiceIds.has(payment.invoiceId));

  return <>
    <PageHeader eyebrow="CUSTOMER ACCOUNT" title="Customer transactions" description="View the invoice and payment activity associated with a selected customer." />
    <div className="panel listing-panel">
      <label className="field customer-statement-select"><span>Customer</span><select value={customer?.id ?? ""} onChange={(event) => setCustomerId(event.target.value)} disabled={customers.length === 0}>
        {customers.length === 0 && <option value="">No customers available</option>}
        {customers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.company ? ` · ${entry.company}` : ""}</option>)}
      </select></label>
      {!customer ? <EmptyState title="No customers available" description="Add a customer before viewing transactions." /> : <CustomerLedger customer={customer} invoices={issuedInvoices} payments={customerPayments} />}
    </div>
  </>;
}

function CustomerLedger({ customer, invoices, payments }: { customer: Customer; invoices: Invoice[]; payments: Payment[] }) {
  const entries = [
    ...invoices.map((invoice) => ({
      id: invoice.id,
      date: invoice.issueDate,
      type: "Invoice",
      reference: invoice.number,
      debitCents: invoice.totalCents,
      creditCents: 0,
      currency: invoice.currency,
      detail: getInvoiceStatus(invoice),
    })),
    ...payments.map((payment) => ({
      id: payment.id,
      date: payment.date,
      type: "Payment",
      reference: payment.invoiceNumber,
      debitCents: 0,
      creditCents: payment.amountCents,
      currency: payment.currency,
      detail: `${payment.method}${payment.reference && payment.reference !== "—" ? ` · ${payment.reference}` : ""}`,
    })),
  ].sort((left, right) => right.date.localeCompare(left.date));

  return <div className="table-scroll"><table className="data-table">
    <thead><tr><th>DATE</th><th>TYPE</th><th>REFERENCE</th><th>DETAILS</th><th>DEBIT</th><th>CREDIT</th></tr></thead>
    <tbody>{entries.map((entry) => <tr key={`${entry.type}-${entry.id}`}>
      <td>{formatDate(entry.date)}</td><td><span className="category-pill">{entry.type}</span></td><td>{entry.reference}</td><td>{entry.detail}</td>
      <td>{entry.debitCents ? formatMoney(entry.debitCents, entry.currency) : "—"}</td>
      <td>{entry.creditCents ? formatMoney(entry.creditCents, entry.currency) : "—"}</td>
    </tr>)}</tbody>
    {entries.length === 0 && <tbody><tr><td colSpan={6}><EmptyState title="No transactions yet" description={`${customer.name} does not have any issued invoices or payments.`} /></td></tr></tbody>}
  </table></div>;
}

function ProductsPage({ products, totalCount, currency, search, onNew, itemKind, onEdit, onArchive }: {
  products: Product[];
  totalCount: number;
  currency: string;
  search: string;
  onNew: () => void;
  itemKind: "product" | "service";
  onEdit: (product: Product) => void;
  onArchive: (product: Product) => void;
}) {
  const isService = itemKind === "service";
  const itemName = isService ? "service" : "product";
  return <>
    <PageHeader eyebrow={isService ? "SERVICES YOU OFFER" : "PRODUCT CATALOG"} title={isService ? "Services" : "Products"} description={`Manage your ${itemName}s and choose them directly when creating an invoice.`} action={<button className="button button-primary" onClick={onNew}><Plus size={17} /> Add {itemName}</button>} />
    <div className="panel listing-panel">
      <div className="list-toolbar simple-toolbar"><div><strong>{totalCount} {itemName}{totalCount === 1 ? "" : "s"}</strong><span> · Your billable {isService ? "services" : "products"}.</span></div><span className="toolbar-note"><Package size={15} /> {isService ? "Service catalog" : "Product catalog"}</span></div>
      {products.length === 0 ? <EmptyState title={`No ${itemName}s found`} description={search ? "Try a different search." : `Add a ${itemName} to speed up invoice creation.`} action={!search && <button className="button button-primary" onClick={onNew}><Plus size={16} /> Add {itemName}</button>} /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>{isService ? "SERVICE" : "PRODUCT"}</th><th>{isService ? "SERVICE CODE" : "SKU"}</th>{!isService && <th>CATEGORY</th>}<th>DESCRIPTION</th><th>{isService ? "PRICE" : "UNIT PRICE"}</th><th>TAX</th><th>ACTIONS</th></tr></thead><tbody>
        {products.map((product) => <tr key={product.id}>
          <td><div className="product-cell"><span className="product-icon"><Package size={17} /></span><strong>{product.name}</strong></div></td>
          <td>{product.code || "—"}</td>
          {!isService && <td><span className="category-pill">{product.category || "General"}</span></td>}
          <td>{product.description || "—"}</td>
          <td><strong className="amount-cell">{formatMoney(product.priceCents, currency)}</strong></td>
          <td>{product.taxRateBps == null ? "Default" : `${(product.taxRateBps / 100).toFixed(2)}%`}</td>
          <td><div className="record-row-actions"><button type="button" className="button button-quiet" onClick={() => onEdit(product)}>Edit</button><button type="button" className="button button-danger-outline" onClick={() => onArchive(product)}>Archive</button></div></td>
        </tr>)}
      </tbody></table></div>}
      <div className="table-footer"><span>Showing <strong>{products.length}</strong> of <strong>{totalCount}</strong> items</span></div>
    </div>
  </>;
}

function CatalogCategoriesPage({ products, onAdd }: { products: Product[]; onAdd: () => void }) {
  const categories = [...products.filter((product) => (product.kind ?? "product") === "product").reduce((counts, product) => {
    const category = product.category.trim() || "General";
    counts.set(category, (counts.get(category) ?? 0) + 1);
    return counts;
  }, new Map<string, number>())].sort(([left], [right]) => left.localeCompare(right));
  return <>
    <PageHeader eyebrow="PRODUCT ORGANIZATION" title="Categories" description="Categories are assigned to products in the product form and summarized here." action={<button className="button button-primary" onClick={onAdd}><Plus size={17} /> Add product</button>} />
    <div className="panel listing-panel">
      {categories.length === 0 ? <EmptyState title="No product categories yet" description="Add a product and enter a category to start organizing your catalog." action={<button className="button button-primary" onClick={onAdd}><Plus size={16} /> Add product</button>} /> : <div className="table-scroll"><table className="data-table">
        <thead><tr><th>CATEGORY</th><th>PRODUCTS</th></tr></thead>
        <tbody>{categories.map(([category, count]) => <tr key={category}><td><span className="category-pill">{category}</span></td><td>{count}</td></tr>)}</tbody>
      </table></div>}
    </div>
  </>;
}

function UnitsOfMeasurePage({ products, onAdd }: { products: Product[]; onAdd: () => void }) {
  const units = [...products.reduce((counts, product) => {
    const unit = product.unitOfMeasure?.trim() || "unit";
    counts.set(unit, (counts.get(unit) ?? 0) + 1);
    return counts;
  }, new Map<string, number>())].sort(([left], [right]) => left.localeCompare(right));
  return <>
    <PageHeader eyebrow="PRODUCT ORGANIZATION" title="Units of measure" description="Review the units currently used in your catalog. Choose or enter a unit when adding a product." action={<button className="button button-primary" onClick={onAdd}><Plus size={17} /> Add product</button>} />
    <div className="panel listing-panel">
      {units.length === 0 ? <EmptyState title="No catalog units yet" description="Units you use on products will appear here." action={<button className="button button-primary" onClick={onAdd}><Plus size={16} /> Add product</button>} /> : <div className="table-scroll"><table className="data-table">
        <thead><tr><th>UNIT</th><th>CATALOG ITEMS</th></tr></thead>
        <tbody>{units.map(([unit, count]) => <tr key={unit}><td><span className="category-pill">{unit}</span></td><td>{count}</td></tr>)}</tbody>
      </table></div>}
    </div>
  </>;
}

function PaymentsPage({ payments, totalCount, currency, search, onNew, onOpenInvoice, title }: { payments: Payment[]; totalCount: number; currency: string; search: string; onNew: () => void; onOpenInvoice: (payment: Payment) => void; title: string }) {
  const total = formatCurrencyTotals(payments.map((payment) => ({ amountCents: payment.amountCents, currency: payment.currency })), currency);
  return <>
    <PageHeader eyebrow="MONEY IN" title={title} description="A clear record of every payment received from your customers." action={<button className="button button-primary" onClick={onNew}><Plus size={17} /> Record payment</button>} />
    <div className="mini-stats-row"><div className="panel mini-stat"><span>Total received {search && "in results"}</span><strong>{total}</strong></div><div className="panel mini-stat"><span>Transactions</span><strong>{payments.length}</strong></div><div className="panel mini-stat"><span>Payment methods</span><strong>{new Set(payments.map((payment) => payment.method)).size}</strong></div></div>
    <div className="panel listing-panel">
      <div className="list-toolbar simple-toolbar"><div><strong>Payment history</strong><span> · {totalCount} recorded transactions.</span></div><span className="toolbar-note"><CreditCard size={15} /> All transactions</span></div>
      {payments.length === 0 ? <EmptyState title="No payments found" description={search ? "Try a different search." : "Record a payment to keep your invoice balances up to date."} action={!search && <button className="button button-primary" onClick={onNew}><Plus size={16} /> Record payment</button>} /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>TRANSACTION</th><th>CUSTOMER</th><th>DATE</th><th>METHOD</th><th>REFERENCE</th><th>AMOUNT</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>
        {payments.map((payment) => <tr key={payment.id} onClick={() => onOpenInvoice(payment)}><td><button className="table-primary-link" onClick={(event) => { event.stopPropagation(); onOpenInvoice(payment); }}>{payment.invoiceNumber}</button></td><td><strong>{payment.customerName}</strong></td><td>{formatDate(payment.date)}</td><td><span className="category-pill">{payment.method}</span></td><td className="reference-cell">{payment.reference}</td><td><strong className="payment-positive">+{formatMoney(payment.amountCents, payment.currency)}</strong></td><td><button className="icon-button" aria-label={`Open invoice ${payment.invoiceNumber}`} onClick={(event) => { event.stopPropagation(); onOpenInvoice(payment); }}><ArrowRight size={16} /></button></td></tr>)}
      </tbody></table></div>}
      <div className="table-footer"><span>Showing <strong>{payments.length}</strong> of <strong>{totalCount}</strong> payments</span></div>
    </div>
  </>;
}

function OutstandingPaymentsPage({ invoices, currency, onOpen }: { invoices: Invoice[]; currency: string; onOpen: (invoice: Invoice) => void }) {
  const outstandingBalance = formatCurrencyTotals(invoices.map((invoice) => ({
    amountCents: Math.max(0, invoice.totalCents - invoice.amountPaidCents - (invoice.creditedCents ?? 0)),
    currency: invoice.currency,
  })), currency);
  return <>
    <PageHeader eyebrow="MONEY DUE" title="Outstanding payments" description="Track unpaid invoice balances and open an invoice to record a full or partial payment." />
    <div className="mini-stats-row"><div className="panel mini-stat"><span>Invoices awaiting payment</span><strong>{invoices.length}</strong></div><div className="panel mini-stat"><span>Outstanding balance</span><strong>{outstandingBalance}</strong></div></div>
    <div className="panel listing-panel">
      {invoices.length === 0 ? <EmptyState title="Nothing outstanding" description="Issued invoices with a remaining balance will appear here." /> : <div className="table-scroll"><table className="data-table">
        <thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DUE DATE</th><th>INVOICE TOTAL</th><th>PAID</th><th>BALANCE DUE</th><th>STATUS</th><th>ACTION</th></tr></thead>
        <tbody>{invoices.map((invoice) => {
          const balance = Math.max(0, invoice.totalCents - invoice.amountPaidCents - (invoice.creditedCents ?? 0));
          return <tr key={invoice.id}>
            <td><button className="table-primary-link" onClick={() => onOpen(invoice)}>{invoice.number}</button></td>
            <td><strong>{invoice.customerName}</strong></td>
            <td>{formatDate(invoice.dueDate)}</td>
            <td>{formatMoney(invoice.totalCents, invoice.currency)}</td>
            <td>{formatMoney(invoice.amountPaidCents, invoice.currency)}</td>
            <td><strong className="amount-cell">{formatMoney(balance, invoice.currency)}</strong></td>
            <td><StatusBadge status={getInvoiceStatus(invoice)} /></td>
            <td><button className="button button-secondary quote-convert" onClick={() => onOpen(invoice)}>Open invoice</button></td>
          </tr>;
        })}</tbody>
      </table></div>}
    </div>
  </>;
}

function PaymentMethodsPage() {
  const methods = [
    { name: "M-Pesa", description: "Mobile-money payments; add the transaction code as the reference." },
    { name: "Bank transfer", description: "Record the bank reference or deposit identifier." },
    { name: "Cash", description: "Log cash received against an invoice." },
    { name: "Card", description: "Record card payments processed through your existing terminal." },
    { name: "Cheque", description: "Record the cheque number in the transaction reference." },
    { name: "Other", description: "Use for another offline or externally processed payment method." },
  ];
  return <>
    <PageHeader eyebrow="PAYMENT OPTIONS" title="Payment methods" description="These methods are available when recording customer payments. External payment processing is not connected here." />
    <div className="panel listing-panel">
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>METHOD</th><th>HOW TO RECORD IT</th><th>AVAILABILITY</th></tr></thead>
        <tbody>{methods.map((method) => <tr key={method.name}>
          <td><strong>{method.name}</strong></td>
          <td>{method.description}</td>
          <td><span className="category-pill">Supported</span></td>
        </tr>)}</tbody>
      </table></div>
    </div>
  </>;
}

function QuotationsPage({ quotations, serverMode, onCreate, onConvert, onDownload, onSendEmail }: {
  quotations: Quotation[];
  serverMode: boolean;
  onCreate: () => void;
  onConvert: (quotation: Quotation) => void;
  onDownload: (quotation: Quotation) => void;
  onSendEmail: (quotation: Quotation) => void;
}) {
  return <>
    <PageHeader eyebrow="BEFORE THE INVOICE" title="Quotations" description="Share a clear estimate before work begins." action={<button className="button button-primary" onClick={onCreate}><Plus size={17} /> New quotation</button>} />
    {quotations.length === 0
      ? <div className="panel quotation-intro"><div className="quotation-art"><div className="quote-sheet"><span /><span /><span /><span /><strong /></div><span className="quotation-spark">✦</span></div><div><span className="eyebrow">START WITH A CLEAR QUOTE</span><h2>Agree on the details first.</h2><p>Create a professional estimate with itemised services, tax and an expiry date. Convert an accepted quotation into an invoice when you’re ready.</p><button className="button button-secondary" onClick={onCreate}><FilePlus2 size={16} /> Create your first quotation</button></div></div>
      : <div className="panel listing-panel"><div className="list-toolbar simple-toolbar"><div><strong>{quotations.length} quotations</strong><span> · Your estimates and approvals.</span></div><span className="toolbar-note"><FilePlus2 size={15} /> Quotations</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>QUOTATION</th><th>CUSTOMER</th><th>ISSUED</th><th>EXPIRES</th><th>AMOUNT</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{quotations.map((quotation) => <tr key={quotation.id}><td><strong className="table-primary-link">{quotation.number}</strong></td><td>{quotation.customerName || "Walk-in Customer"}</td><td>{formatDate(quotation.issueDate)}</td><td>{formatDate(quotation.expiryDate)}</td><td><strong className="amount-cell">{formatMoney(quotation.totalCents, quotation.currency)}</strong></td><td><span className={`status-pill status-${quotation.status === "converted" ? "paid" : quotation.status === "expired" || quotation.status === "rejected" ? "overdue" : "pending"}`}><span className="status-dot" />{quotation.status}</span></td><td><div className="record-row-actions">{serverMode && <><button className="button button-quiet" onClick={() => onDownload(quotation)}>Download PDF</button>{["draft", "sent"].includes(quotation.status) && <button className="button button-quiet" disabled={!quotation.customerEmail} title={quotation.customerEmail ? "Send quotation by email" : "Add a recipient email before sending"} onClick={() => onSendEmail(quotation)}>Send email</button>}</>}{["draft", "accepted"].includes(quotation.status) && <button className="button button-secondary quote-convert" onClick={() => onConvert(quotation)}>Convert to invoice</button>}</div></td></tr>)}</tbody></table></div></div>}
  </>;
}

function ReportsPage({
  invoices, payments, currency, onExport,
}: {
  invoices: Invoice[];
  payments: Payment[];
  currency: string;
  onExport?: (report: "invoices" | "payments" | "outstanding" | "tax") => void;
}) {
  const statusCounts = (["Paid", "Pending", "Overdue", "Draft", "Void"] as InvoiceStatus[]).map((status) => ({ status, count: invoices.filter((invoice) => getInvoiceStatus(invoice) === status).length }));
  const totalPaid = formatCurrencyTotals(payments.map((payment) => ({ amountCents: payment.amountCents, currency: payment.currency })), currency);
  const totalOutstanding = formatCurrencyTotals(invoices.filter((invoice) => !invoice.isDraft && !invoice.isVoid).map((invoice) => ({ amountCents: Math.max(0, invoice.totalCents - invoice.amountPaidCents), currency: invoice.currency })), currency);
  return <>
    <PageHeader eyebrow="THE BIG PICTURE" title="Reports" description="A simple snapshot of your invoicing and cash flow." action={<div className="report-export-actions"><button className="button button-quiet" onClick={() => window.print()}><ArrowDownLeft size={15} /> Print report</button>{onExport && (["invoices", "payments", "outstanding", "tax"] as const).map((report) => <button className="button button-quiet" key={report} onClick={() => onExport(report)}><Download size={14} /> {report === "tax" ? "Tax CSV" : `${report[0].toUpperCase()}${report.slice(1)} CSV`}</button>)}</div>} />
    <div className="report-stat-grid"><div className="panel report-stat"><span><i className="report-dot blue-dot" />Total invoiced</span><strong>{formatCurrencyTotals(invoices.filter((invoice) => !invoice.isDraft && !invoice.isVoid).map((invoice) => ({ amountCents: invoice.totalCents, currency: invoice.currency })), currency)}</strong><small>Issued invoices, before payments</small></div><div className="panel report-stat"><span><i className="report-dot green-dot" />Collected</span><strong>{totalPaid}</strong><small>Recorded customer payments</small></div><div className="panel report-stat"><span><i className="report-dot yellow-dot" />Outstanding</span><strong>{totalOutstanding}</strong><small>Remaining balance on issued invoices</small></div></div>
    <div className="report-content-grid"><div className="panel report-breakdown"><div className="panel-heading"><div><h2>Invoice status</h2><p>Current status across all invoices</p></div></div>{statusCounts.map(({ status, count }) => <div className="report-status-row" key={status}><StatusBadge status={status} /><div className="report-track"><span className={`report-fill fill-${status.toLowerCase()}`} style={{ width: `${invoices.length ? Math.max(count ? 5 : 0, count / invoices.length * 100) : 0}%` }} /></div><strong>{count}</strong></div>)}</div><div className="panel report-breakdown"><div className="panel-heading"><div><h2>Recent payments</h2><p>Your latest incoming transactions</p></div></div>{payments.length === 0 ? <p className="muted-empty">No payment data yet.</p> : [...payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((payment) => <div className="report-payment-row" key={payment.id}><div className="activity-icon"><ArrowDownLeft size={15} /></div><div><strong>{payment.customerName}</strong><small>{payment.invoiceNumber} · {formatDate(payment.date)}</small></div><strong className="payment-positive">{formatMoney(payment.amountCents, currency)}</strong></div>)}</div></div>
  </>;
}

function SettingsPage({ settings, serverMode, userEmail, userRole, onChange, onSave, onReset }: { settings: AppSettings; serverMode: boolean; userEmail: string; userRole: string; onChange: (settings: AppSettings) => void; onSave: () => void; onReset: () => void }) {
  return <>
    <PageHeader eyebrow="MAKE IT YOURS" title="System Settings" description="Manage your business details, invoice defaults, subscription, and workspace preferences." action={serverMode ? <button className="button button-primary" onClick={onSave}>Save business settings</button> : undefined} />
    <div className="settings-layout">
      <nav className="settings-nav"><a className="settings-nav-active" href="#business">Business profile</a><a href="#invoicing">Invoicing</a><a href="#appearance">Appearance</a>{serverMode && <><a href="#account-security">Account security</a><a href="#invoice-templates">Invoice templates</a><a href="#business-administration">Branches and team</a><a href="#subscription">Subscription</a></>}<a href="#data">Workspace data</a></nav>
      <div className="settings-sections">
        <section className="panel settings-section" id="business"><div className="panel-heading"><div><h2>Business profile</h2><p>{settings.letterheadUrl ? "Business details are optional while you use a complete letterhead." : settings.logoUrl ? "All four details are required when you use a logo." : "This information appears on your invoices when you use a logo."}</p></div><span className="settings-section-icon"><BriefcaseBusiness size={17} /></span></div><div className="form-grid"><label className="field"><span>Business name{settings.logoUrl ? " *" : ""}</span><input value={settings.businessName} required={Boolean(settings.logoUrl)} onChange={(event) => onChange({ ...settings, businessName: event.target.value })} /></label><label className="field"><span>Business email{settings.logoUrl ? " *" : ""}</span><input type="email" value={settings.email} required={Boolean(settings.logoUrl)} onChange={(event) => onChange({ ...settings, email: event.target.value })} /></label><label className="field"><span>Phone number{settings.logoUrl ? " *" : ""}</span><input value={settings.phone} required={Boolean(settings.logoUrl)} onChange={(event) => onChange({ ...settings, phone: event.target.value })} /></label><label className="field"><span>Business address{settings.logoUrl ? " *" : ""}</span><input value={settings.address} required={Boolean(settings.logoUrl)} onChange={(event) => onChange({ ...settings, address: event.target.value })} /></label></div><BusinessBranding settings={settings} serverMode={serverMode} canManage={!serverMode || userRole === "owner" || userRole === "admin"} onChange={onChange} /></section>
        <section className="panel settings-section" id="invoicing"><div className="panel-heading"><div><h2>Invoice defaults</h2><p>Choose your default currency and tax rate.</p></div><span className="settings-section-icon"><FileText size={17} /></span></div><div className="form-grid"><label className="field"><span>Default currency</span><select value={settings.currency} onChange={(event) => onChange({ ...settings, currency: event.target.value })}><option value="KES">KES · Kenyan Shilling</option><option value="USD">USD · US Dollar</option><option value="EUR">EUR · Euro</option><option value="GBP">GBP · British Pound</option><option value="UGX">UGX · Ugandan Shilling</option><option value="TZS">TZS · Tanzanian Shilling</option></select></label><label className="field"><span>Default VAT / tax (%)</span><input type="number" min="0" max="100" step="0.01" value={(settings.taxRateBps / 100).toFixed(2)} onChange={(event) => onChange({ ...settings, taxRateBps: Math.round(Number(event.target.value) * 100) })} /></label></div><p className="settings-note"><CircleHelp size={15} /> Changes apply to new invoices. Existing invoices keep their original currency and tax calculation.</p></section>
        <section className="panel settings-section" id="appearance">
          <div className="panel-heading"><div><h2>Appearance</h2><p>Choose a coordinated accent and readable font color for your workspace.</p></div><span className="settings-section-icon"><Palette size={17} /></span></div>
          <div className="appearance-theme-grid" role="group" aria-label="Workspace color theme">
            {([
              { id: "blue", label: "Ocean blue", color: "#6385ff", font: "#dce6ff", lightFont: "#203560" },
              { id: "emerald", label: "Smart POS green", color: "#17633a", font: "#d7f8e9", lightFont: "#173f2b" },
              { id: "violet", label: "Violet", color: "#9b7bf5", font: "#eee5ff", lightFont: "#402b70" },
              { id: "rose", label: "Rose", color: "#ec6b91", font: "#ffe3eb", lightFont: "#702b45" },
              { id: "amber", label: "Amber", color: "#e5a83b", font: "#fff1d2", lightFont: "#63451a" },
            ] as const).map((theme) => <button type="button" key={theme.id} className={`appearance-theme-option ${settings.colorTheme === theme.id ? "appearance-theme-selected" : ""}`} aria-pressed={(settings.colorTheme ?? "emerald") === theme.id} onClick={() => onChange({ ...settings, colorTheme: theme.id })}>
              <span className="appearance-theme-swatch" style={{ backgroundColor: theme.color }} />
              <span className="appearance-theme-label"><strong>{theme.label}</strong><small style={{ color: settings.lightMode ? theme.lightFont : theme.font }}>Aa · sample text</small></span>
              <span className="appearance-theme-check">{settings.colorTheme === theme.id ? <Check size={15} /> : null}</span>
            </button>)}
          </div>
          <label className="setting-toggle-row appearance-light-toggle"><div><strong>Light theme</strong><small>Switch between light and dark surfaces; the selected accent and font colors adapt automatically.</small></div><button role="switch" aria-checked={settings.lightMode} className={`toggle-switch ${settings.lightMode ? "toggle-on" : ""}`} onClick={() => onChange({ ...settings, lightMode: !settings.lightMode })}><span /></button></label>
        </section>
        {serverMode && <AccountSecurity email={userEmail} />}
        {serverMode && <InvoiceTemplates canManage={userRole === "owner" || userRole === "admin"} />}
        {serverMode && <BusinessAdministration businessRole={userRole} />}
        {serverMode && <SubscriptionPanel />}
        <section className="panel settings-section" id="data"><div className="panel-heading"><div><h2>Workspace data</h2><p>{serverMode ? "Records are stored in your business database and isolated from other businesses." : "Your records are saved in this browser on this device."}</p></div><span className="settings-section-icon"><BriefcaseBusiness size={17} /></span></div><div className="data-notice"><span><Check size={16} /></span><div><strong>{serverMode ? "Secure business workspace" : "Local demo workspace"}</strong><p>{serverMode ? "Sign out when using a shared device. Your business data is stored on the configured MySQL server." : "Data is stored in this browser only. Cloud sync, team accounts and backups aren’t connected yet."}</p></div></div>{!serverMode && <button className="button button-danger-outline" onClick={onReset}>Restore sample workspace</button>}</section>
      </div>
    </div>
  </>;
}

export default App;
