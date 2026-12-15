import { useEffect, useState } from "react";
import {
  ArrowDown, ArrowRight, ArrowUpRight, BarChart3, BriefcaseBusiness, Check, ChevronDown,
  CircleHelp, FileCheck2, FileText, Globe2, Layers3, LockKeyhole, Menu, MessageCircle,
  Package, PieChart, Receipt, ShieldCheck, Sparkles, Users, WalletCards, X,
} from "lucide-react";
import { apiRequest } from "../lib/api";

export type PublicPage = "home" | "about" | "features" | "pricing" | "contact" | "terms" | "privacy";
type Plan = {
  code: string;
  name: string;
  monthlyPriceCents: number | null;
  invoiceLimit: number | null;
  userLimit: number | null;
};

const navigation: { label: string; path: string }[] = [
  { label: "Home", path: "/" },
  { label: "About Us", path: "/about" },
  { label: "Features", path: "/features" },
  { label: "Pricing", path: "/pricing" },
  { label: "Contact Us", path: "/contact" },
];

const featureCards = [
  { icon: FileText, title: "Invoices that look the part", copy: "Create, issue, download, and email professional invoices with your brand, line-item tax, and clear payment terms." },
  { icon: FileCheck2, title: "Quotations to invoices", copy: "Prepare quotes for customers, send the PDF, then convert accepted work into an invoice draft." },
  { icon: Users, title: "Customer records", copy: "Keep contact details, statements, transactions, and invoice history together in one workspace." },
  { icon: Package, title: "Products and services", copy: "Build a reusable catalog with codes, units, categories, prices, and tax settings." },
  { icon: WalletCards, title: "Payment visibility", copy: "Record partial or complete payments, track outstanding balances, and review payment history." },
  { icon: BarChart3, title: "Reports and insights", copy: "Review revenue, overdue balances, expenses, and tax summaries with downloadable reports." },
  { icon: Receipt, title: "Expenses and suppliers", copy: "Organize supplier details and expense records, including input tax and audit history." },
  { icon: Layers3, title: "Multiple businesses", copy: "Switch between authorized business workspaces while keeping each business’s records isolated." },
];

function useReveal(page: PublicPage) {
  useEffect(() => {
    const nodes = [...document.querySelectorAll<HTMLElement>(".public-reveal")];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      nodes.forEach((node) => node.classList.add("public-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("public-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [page]);
}

function PublicCount({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let frame = 0;
    const node = document.querySelector(`[data-count="${value}${suffix}"]`);
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setCount(value);
        return;
      }
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / 850);
        setCount(Math.round(value * (1 - (1 - progress) ** 3)));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, suffix]);
  return <strong data-count={`${value}${suffix}`}>{count}{suffix}</strong>;
}

function formatPrice(cents: number | null) {
  if (cents === null) return "Let's talk";
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function SiteLink({ href, onNavigate, className, children }: {
  href: string;
  onNavigate: (path: string) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return <a className={className} href={href} onClick={(event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(href);
  }}>{children}</a>;
}

export default function PublicSite({ page, onNavigate }: { page: PublicPage; onNavigate: (path: string) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansError, setPlansError] = useState("");
  const [faqOpen, setFaqOpen] = useState(0);
  useReveal(page);

  useEffect(() => {
    if (page !== "pricing" && page !== "home") return;
    let active = true;
    apiRequest<Plan[]>("/auth/plans").then((result) => {
      if (active) setPlans(result);
    }).catch((error: unknown) => {
      if (active) setPlansError(error instanceof Error ? error.message : "Pricing is temporarily unavailable.");
    });
    return () => { active = false; };
  }, [page]);

  const title = page === "about" ? "Built for the business behind every invoice."
    : page === "features" ? "The work behind billing, in one place."
      : page === "pricing" ? "A plan that can grow with your business."
        : page === "contact" ? "Let's make billing feel simpler."
          : page === "terms" ? "Terms of Service"
            : page === "privacy" ? "Privacy Policy" : "";

  return <div className="public-site">
    <header className="public-header">
      <div className="public-header-inner">
        <SiteLink href="/" onNavigate={onNavigate} className="public-brand">
          <span className="public-brand-mark"><FileText size={19} /></span>
          <span>smart invoice <strong>pro</strong></span>
        </SiteLink>
        <button className="public-menu-toggle" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav className={`public-nav${menuOpen ? " public-nav-open" : ""}`} aria-label="Public navigation">
          {navigation.map((item) => <SiteLink key={item.path} href={item.path} onNavigate={(path) => { setMenuOpen(false); onNavigate(path); }} className={page === item.label.toLowerCase().replace(" us", "") ? "public-nav-active" : undefined}>{item.label}</SiteLink>)}
          <SiteLink href="/login" onNavigate={(path) => { setMenuOpen(false); onNavigate(path); }} className="public-signin">Sign In</SiteLink>
          <SiteLink href="/register" onNavigate={(path) => { setMenuOpen(false); onNavigate(path); }} className="public-button public-button-small">Get Started <ArrowUpRight size={15} /></SiteLink>
        </nav>
      </div>
    </header>

    {page === "home" ? <>
      <main>
        <section className="public-hero public-container">
          <div className="public-hero-copy">
            <span className="public-kicker"><Sparkles size={14} /> A calmer way to run your billing</span>
            <h1>Make every invoice<br />feel <span>effortless.</span></h1>
            <p>Create polished invoices, follow payments, and keep your business moving—with one secure workspace designed for the details that matter.</p>
            <div className="public-hero-actions">
              <SiteLink href="/register" onNavigate={onNavigate} className="public-button">Get Started Free <ArrowRight size={17} /></SiteLink>
              <SiteLink href="/features" onNavigate={onNavigate} className="public-button-quiet"><span className="public-play"><ArrowDown size={14} /></span> Explore Features</SiteLink>
            </div>
            <div className="public-trust-note"><ShieldCheck size={15} /> Private workspaces. Clear records. Your business stays yours.</div>
          </div>
          <div className="public-hero-art" aria-label="Smart Invoice dashboard preview">
            <div className="public-orbit public-orbit-one" />
            <div className="public-orbit public-orbit-two" />
            <div className="public-float-tag public-float-left"><span className="public-float-icon"><Check size={15} /></span><span><strong>Invoice issued</strong><small>Ready to share</small></span></div>
            <div className="public-dashboard">
              <div className="public-dash-top"><span className="public-dash-brand"><i /> smart invoice</span><span className="public-dash-sample">SAMPLE PREVIEW</span><span className="public-dash-avatar">JM</span></div>
              <div className="public-dash-heading"><div><small>MONDAY, DECEMBER 15</small><strong>Good morning, James</strong></div><span className="public-dash-add">＋ New invoice</span></div>
              <div className="public-dash-stats">
                <div><small>Total invoiced</small><strong>KES 248,500</strong><span>↗ This month</span></div>
                <div><small>Awaiting payment</small><strong>KES 64,200</strong><span className="public-dash-muted">Across 8 invoices</span></div>
              </div>
              <div className="public-dash-chart"><div className="public-dash-chart-head"><strong>Revenue overview</strong><small>Last 6 months</small></div><svg viewBox="0 0 430 112" role="img" aria-label="Decorative revenue trend preview"><defs><linearGradient id="landing-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9569ff" stopOpacity=".3" /><stop offset="1" stopColor="#9569ff" stopOpacity="0" /></linearGradient></defs><path d="M0 92 C45 78 52 75 82 82 S133 57 164 68 S215 34 248 50 S301 21 330 38 S382 13 430 9 V112 H0Z" fill="url(#landing-fill)" /><path d="M0 92 C45 78 52 75 82 82 S133 57 164 68 S215 34 248 50 S301 21 330 38 S382 13 430 9" fill="none" stroke="#a78bfa" strokeWidth="3" /></svg></div>
              <div className="public-dash-invoice"><span className="public-invoice-mark"><FileText size={15} /></span><span><strong>INV-2026-0048</strong><small>Northstar Creative · Due in 7 days</small></span><b>KES 28,500</b></div>
            </div>
            <div className="public-float-tag public-float-right"><span className="public-float-chart"><BarChart3 size={16} /></span><span><strong>All caught up</strong><small>Payments tracked</small></span></div>
            <div className="public-hero-glow" />
          </div>
        </section>

        <section className="public-proof public-container public-reveal">
          <p>Thoughtful tools for the everyday work of running a business</p>
          <div className="public-proof-items"><span><FileCheck2 /> Clear invoicing</span><span><LockKeyhole /> Secure by design</span><span><Globe2 /> Built for business</span><span><PieChart /> Useful insight</span></div>
        </section>

        <section className="public-section public-container">
          <div className="public-section-heading public-reveal"><span className="public-kicker">LESS ADMIN. MORE MOMENTUM.</span><h2>All the essentials.<br /><span>Nothing in your way.</span></h2><p>From the first quote to the final payment, keep the important details connected.</p></div>
          <div className="public-feature-grid">{featureCards.slice(0, 6).map(({ icon: Icon, title: cardTitle, copy }, index) => <article className="public-feature-card public-reveal" style={{ "--reveal-delay": `${index * 70}ms` } as React.CSSProperties} key={cardTitle}><span className="public-feature-icon"><Icon size={19} /></span><h3>{cardTitle}</h3><p>{copy}</p><SiteLink href="/features" onNavigate={onNavigate} className="public-text-link">Explore feature <ArrowRight size={14} /></SiteLink></article>)}</div>
        </section>

        <section className="public-metrics"><div className="public-container public-metric-grid">
          <div className="public-reveal"><PublicCount value={4} /><span>recurring billing frequencies</span></div>
          <div className="public-reveal"><PublicCount value={14} /><span>day Starter plan trial</span></div>
          <div className="public-reveal"><PublicCount value={100} /><span>line items per invoice</span></div>
          <div className="public-reveal"><PublicCount value={5} /><span>photos per invoice</span></div>
        </div></section>

        <section className="public-section public-container public-benefit-row">
          <div className="public-benefit-visual public-reveal"><div className="public-benefit-card"><span className="public-benefit-top"><span>PAYMENT RECEIVED</span><Check size={16} /></span><strong>+ KES 18,500</strong><small>Invoice #INV-2026-0048 · Today</small><div className="public-benefit-progress"><i /></div><div className="public-benefit-bottom"><span>Invoice balance</span><b>KES 10,000</b></div></div><span className="public-benefit-orb" /></div>
          <div className="public-benefit-copy public-reveal"><span className="public-kicker">A CLEARER PICTURE</span><h2>Know where things stand.</h2><p>See what has been billed, what has been paid, and what still needs a follow-up. Keep customer history and business activity close at hand.</p><ul><li><Check /> Payment history and partial payments</li><li><Check /> Overdue and outstanding invoice views</li><li><Check /> Exportable reports and tax summaries</li></ul><SiteLink href="/features" onNavigate={onNavigate} className="public-text-link">See how it works <ArrowRight size={15} /></SiteLink></div>
        </section>

        <section className="public-section public-container public-price-preview">
          <div className="public-section-heading public-reveal"><span className="public-kicker">STRAIGHTFORWARD PLANS</span><h2>Start small.<br /><span>Grow without guesswork.</span></h2><p>Explore the current Smart Invoice plans and find a good fit for your team.</p></div>
          <div className="public-preview-plans">{plansError ? <p className="public-inline-error" role="alert">{plansError}</p> : plans.length ? plans.slice(0, 3).map((plan) => <div className="public-preview-plan public-reveal" key={plan.code}><span>{plan.name}</span><strong>{plan.monthlyPriceCents === null ? "Custom" : formatPrice(plan.monthlyPriceCents)}<small>{plan.monthlyPriceCents === null ? "" : "/ month"}</small></strong><SiteLink href="/pricing" onNavigate={onNavigate} className="public-text-link">Plan details <ArrowRight size={14} /></SiteLink></div>) : <div className="public-plan-loading">Loading current plans…</div>}</div>
          <SiteLink href="/pricing" onNavigate={onNavigate} className="public-button-quiet public-pricing-link">Compare all plans <ArrowRight size={15} /></SiteLink>
        </section>

        <section className="public-section public-container public-faq-section">
          <div className="public-section-heading public-reveal"><span className="public-kicker">GOOD TO KNOW</span><h2>Questions, <span>answered.</span></h2></div>
          <div className="public-faq-list">{[
            ["Can I create an account for my business?", "Yes. Create a workspace with your business details, verify your email, and then start setting up your records."],
            ["Can I send invoices to my customers?", "You can generate and download PDFs, and email invoices when SMTP delivery is configured for your workspace."],
            ["Can I add team members?", "Business administrators can add team members and manage their access from the workspace settings."],
            ["What happens to my data?", "Business records are scoped to your authorized workspace. Access is protected by secure sessions and role-based permissions."],
          ].map(([question, answer], index) => <article className={`public-faq-item public-reveal${faqOpen === index ? " public-faq-open" : ""}`} key={question}><button onClick={() => setFaqOpen(faqOpen === index ? -1 : index)} aria-expanded={faqOpen === index}><span>{question}</span><ChevronDown size={17} /></button>{faqOpen === index && <p>{answer}</p>}</article>)}</div>
        </section>

        <section className="public-cta public-container public-reveal"><div><span className="public-kicker">READY WHEN YOU ARE</span><h2>Give your business a little more breathing room.</h2><p>Create a secure workspace and bring your billing into focus.</p></div><SiteLink href="/register" onNavigate={onNavigate} className="public-button">Get Started Free <ArrowRight size={16} /></SiteLink></section>
      </main>
    </> : page === "about" ? <main className="public-subpage public-container">
      <section className="public-subpage-hero public-reveal"><span className="public-kicker">ABOUT SMART INVOICE</span><h1>{title}</h1><p>We’re building practical tools to help small businesses spend less time piecing together their billing—and more time doing the work they care about.</p></section>
      <section className="public-about-grid"><article className="public-about-card public-reveal"><span className="public-feature-icon"><Sparkles /></span><h2>Our mission</h2><p>Make everyday financial administration clearer, more reliable, and more approachable for growing businesses.</p></article><article className="public-about-card public-reveal"><span className="public-feature-icon"><Globe2 /></span><h2>Our vision</h2><p>A business owner should be able to understand their billing at a glance and trust that the details are in order.</p></article></section>
      <section className="public-about-why public-reveal"><div><span className="public-kicker">WHY SMART INVOICE</span><h2>Designed around real business routines.</h2></div><p>Invoices, customers, payments, quotations, expenses, and reports belong together. Smart Invoice connects those workflows in a workspace with clear permissions, audit history, and business-level data separation.</p></section>
      <section className="public-about-benefits"><h2 className="public-reveal">A little less busywork.</h2><div className="public-benefits-grid">{["Keep customer and invoice history together", "Create consistent, branded documents", "Track balances and payment activity", "Work with your team using clear roles"].map((item) => <div className="public-benefit-chip public-reveal" key={item}><Check size={16} />{item}</div>)}</div></section>
    </main> : page === "features" ? <main className="public-subpage public-container">
      <section className="public-subpage-hero public-reveal"><span className="public-kicker">ONE CONNECTED WORKSPACE</span><h1>{title}</h1><p>Useful workflows that work together, from your first customer record to your monthly review.</p></section>
      <div className="public-features-page-grid">{featureCards.map(({ icon: Icon, title: cardTitle, copy }, index) => <article className="public-feature-card public-feature-page-card public-reveal" style={{ "--reveal-delay": `${index * 50}ms` } as React.CSSProperties} key={cardTitle}><span className="public-feature-icon"><Icon size={19} /></span><h2>{cardTitle}</h2><p>{copy}</p></article>)}
        <article className="public-feature-card public-feature-page-card public-reveal"><span className="public-feature-icon"><BriefcaseBusiness size={19} /></span><h2>Business security</h2><p>Tenant-scoped records, role-based permissions, multi-factor authentication, secure sessions, and audit history help protect business workspaces.</p></article>
        <article className="public-feature-card public-feature-page-card public-reveal"><span className="public-feature-icon"><MessageCircle size={19} /></span><h2>Share documents</h2><p>Download PDF invoices and quotations, or send them by email after delivery settings are configured.</p></article>
      </div>
      <aside className="public-feature-note public-reveal"><CircleHelp size={17} /><p>Smart Invoice currently provides a product and service catalog; live stock counts and inventory movement are not yet available.</p></aside>
    </main> : page === "pricing" ? <main className="public-subpage public-container">
      <section className="public-subpage-hero public-reveal"><span className="public-kicker">PLANS & PRICING</span><h1>{title}</h1><p>Pricing below comes from the current plan configuration. New workspaces start with a 14-day Starter trial. Subscription payments are managed by an administrator; online checkout is not yet available.</p></section>
      {plansError ? <p className="public-inline-error" role="alert">{plansError}</p> : !plans.length ? <p className="public-plan-loading">Loading current plans…</p> : <div className="public-pricing-grid">{plans.map((plan) => <article className={`public-plan-card public-reveal${plan.code === "professional" ? " public-plan-featured" : ""}`} key={plan.code}><span className="public-plan-label">{plan.name}{plan.code === "professional" && <i>Popular</i>}</span><strong className="public-plan-price">{formatPrice(plan.monthlyPriceCents)}{plan.monthlyPriceCents !== null && <small>/ month</small>}</strong><p>{plan.code === "enterprise" ? "For teams with custom needs." : `A ${plan.name.toLowerCase()} workspace for growing teams.`}</p><div className="public-plan-limits"><span><Check size={14} /> {plan.invoiceLimit === null ? "Unlimited invoices" : `${plan.invoiceLimit} invoices / month`}</span><span><Check size={14} /> {plan.userLimit === null ? "Unlimited users" : `${plan.userLimit} ${plan.userLimit === 1 ? "user" : "users"}`}</span></div><SiteLink href={plan.code === "enterprise" ? "/contact" : "/register"} onNavigate={onNavigate} className={plan.code === "professional" ? "public-button" : "public-button-quiet"}>{plan.code === "enterprise" ? "Contact Us" : "Start 14-day trial"} <ArrowRight size={15} /></SiteLink></article>)}</div>}
      <p className="public-pricing-footnote">All amounts are shown in Kenyan Shillings (KES), based on the configured monthly plan prices. Trial and feature availability are subject to the workspace plan settings.</p>
    </main> : page === "contact" ? <main className="public-subpage public-container">
      <section className="public-subpage-hero public-reveal"><span className="public-kicker">CONTACT</span><h1>{title}</h1><p>Questions about getting started, your workspace, or the right plan? Reach out and we’ll point you in the right direction.</p></section>
      <section className="public-contact-grid"><div className="public-contact-card public-reveal"><span className="public-feature-icon"><MessageCircle /></span><h2>Talk to our team</h2><p>For product questions and support, email us or call during business hours.</p><a href="mailto:ekbtech005@gmail.com">ekbtech005@gmail.com <ArrowUpRight size={14} /></a><a href="tel:+254705712310">+254 705 712 310 <ArrowUpRight size={14} /></a></div><div className="public-contact-card public-contact-help public-reveal"><span className="public-feature-icon"><ShieldCheck /></span><h2>Already have a workspace?</h2><p>Sign in to manage invoices, customers, billing records, and team access.</p><SiteLink href="/login" onNavigate={onNavigate} className="public-button">Sign In <ArrowRight size={15} /></SiteLink></div></section>
    </main> : <main className="public-subpage public-container public-legal-page">
      <section className="public-subpage-hero public-reveal"><span className="public-kicker">SMART INVOICE PRO</span><h1>{title}</h1><p>Effective date: December 15, 2026</p></section>
      {page === "terms" ? <article className="public-legal-content public-reveal"><p className="public-legal-notice">These draft terms are provided as a starting point and should be reviewed by qualified legal counsel before production use.</p><h2>Using the service</h2><p>Smart Invoice provides business tools for preparing invoices, quotations, customer records, payment records, expenses, and reports. You are responsible for the accuracy and lawful use of information you enter and documents you issue.</p><h2>Accounts and workspaces</h2><p>Keep your account credentials confidential and provide accurate registration details. You are responsible for activity by users you authorize. Workspace owners and administrators manage team roles and access.</p><h2>Plans and availability</h2><p>Plans, limits, and trial availability are shown in the application and may be updated. Online subscription checkout is not currently provided. The service is supplied as-is and availability may vary while we improve it.</p><h2>Your records</h2><p>You retain responsibility for maintaining appropriate records, backups, tax compliance, and any documents sent to customers. Smart Invoice is not legal, accounting, or tax advice.</p><h2>Contact</h2><p>Questions about these terms? Email <a href="mailto:ekbtech005@gmail.com">ekbtech005@gmail.com</a>.</p></article> : <article className="public-legal-content public-reveal"><p className="public-legal-notice">This draft privacy notice should be reviewed and completed by qualified legal counsel before production use.</p><h2>Information we handle</h2><p>Account details, business profile information, customer and invoice records, and activity required to provide the Smart Invoice service. Sensitive authentication data is protected using access controls and secure storage practices.</p><h2>How information is used</h2><p>We use information to authenticate users, provide workspace features, generate documents and reports, deliver requested emails, protect the service, and meet legal obligations.</p><h2>Workspace privacy</h2><p>Business records are associated with a workspace. Authorized users can access records according to their assigned role. Do not enter information unless you have a lawful basis to do so.</p><h2>Retention and security</h2><p>Records are retained to support service operation and business continuity. We apply technical and organizational safeguards, but no internet service can guarantee absolute security.</p><h2>Contact</h2><p>For privacy questions or requests, email <a href="mailto:ekbtech005@gmail.com">ekbtech005@gmail.com</a>.</p></article>}
    </main>}

    <footer className="public-footer">
      <div className="public-container public-footer-main"><div className="public-footer-brand"><SiteLink href="/" onNavigate={onNavigate} className="public-brand"><span className="public-brand-mark"><FileText size={18} /></span><span>smart invoice <strong>pro</strong></span></SiteLink><p>Clarity for your business billing.</p></div><div className="public-footer-links"><div><strong>Explore</strong>{navigation.slice(1, 4).map((item) => <SiteLink key={item.path} href={item.path} onNavigate={onNavigate}>{item.label}</SiteLink>)}</div><div><strong>Account</strong><SiteLink href="/login" onNavigate={onNavigate}>Sign In</SiteLink><SiteLink href="/register" onNavigate={onNavigate}>Get Started</SiteLink><SiteLink href="/contact" onNavigate={onNavigate}>Contact Us</SiteLink></div><div><strong>Legal</strong><SiteLink href="/terms" onNavigate={onNavigate}>Terms of Service</SiteLink><SiteLink href="/privacy" onNavigate={onNavigate}>Privacy Policy</SiteLink></div></div></div>
      <div className="public-container public-footer-bottom"><span>© {new Date().getFullYear()} Smart Invoice Pro</span><span>Built for business, with care.</span></div>
    </footer>
  </div>;
}
