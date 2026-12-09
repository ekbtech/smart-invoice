import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Circle, FileText, ImagePlus, LayoutTemplate, Maximize2, Minimize2, Palette,
  Plus, Square, Trash2, ZoomIn, ZoomOut,
} from "lucide-react";
import type { Customer, Invoice, InvoiceItem, InvoicePhoto, Product, AppSettings } from "../types";
import { formatDate, formatMoney, makeId } from "../utils";
import { apiRequest, loadInvoicePhotos } from "../lib/api";

type Props = {
  customers: Customer[];
  products: Product[];
  settings: AppSettings;
  currency: string;
  taxRateBps: number;
  invoiceNumber: string;
  serverMode: boolean;
  initialInvoice?: Invoice | null;
  isEditing?: boolean;
  page?: boolean;
  onClose: () => void;
  onManageBranding: () => void;
  onSave: (invoice: Invoice, newPhotos: File[], removedPhotoIds: string[]) => void;
};

type InvoiceTemplate = {
  id: string;
  name: string;
  isDefault: boolean;
  config: NonNullable<Invoice["templateConfig"]>;
};

type DesignConfig = NonNullable<Invoice["templateConfig"]>;
type DesignerTool = "Templates" | "Layout" | "Assets" | "Colours" | "Background" | "Shapes" | "Photos";

const tools: { name: DesignerTool; icon: typeof LayoutTemplate }[] = [
  { name: "Templates", icon: LayoutTemplate },
  { name: "Layout", icon: FileText },
  { name: "Assets", icon: ImagePlus },
  { name: "Colours", icon: Palette },
  { name: "Background", icon: Square },
  { name: "Shapes", icon: Circle },
  { name: "Photos", icon: ImagePlus },
];

const defaultDesignConfig: DesignConfig = {
  primaryColor: "#315eea",
  footerNote: "",
  layout: "classic",
  backgroundColor: "#ffffff",
  tableHeaderColor: "#172033",
  totalColor: "#172033",
  shape: "none",
  showLogo: true,
};
const maxPhotosPerInvoice = 5;
const maxInvoicePhotoBytes = 2 * 1024 * 1024;

function designConfigFor(template: InvoiceTemplate | undefined, settings: AppSettings): DesignConfig {
  return {
    ...defaultDesignConfig,
    layout: settings.invoiceLayout ?? "classic",
    ...template?.config,
  };
}

function blankItem(): InvoiceItem {
  return { id: makeId("item"), description: "", quantity: 1, unitPriceCents: 0 };
}

export default function InvoiceDialog({
  customers, products, settings, currency, taxRateBps, invoiceNumber, serverMode, initialInvoice, isEditing = false, page = false, onClose, onManageBranding, onSave,
}: Props) {
  const [customerId, setCustomerId] = useState(initialInvoice?.customerId ?? "");
  const [recipientName, setRecipientName] = useState(initialInvoice?.customerName ?? "");
  const [recipientCompany, setRecipientCompany] = useState(initialInvoice?.customerCompany ?? "");
  const [recipientEmail, setRecipientEmail] = useState(initialInvoice?.customerEmail ?? "");
  const [recipientPhone, setRecipientPhone] = useState(initialInvoice?.customerPhone ?? "");
  const [recipientAddress, setRecipientAddress] = useState(initialInvoice?.customerAddress ?? "");
  const [saveCustomerToList, setSaveCustomerToList] = useState(false);
  const [issueDate, setIssueDate] = useState(() => isEditing && initialInvoice ? initialInvoice.issueDate : new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    if (isEditing && initialInvoice) return initialInvoice.dueDate;
    const date = new Date();
    date.setDate(date.getDate() + 14);
    return date.toISOString().slice(0, 10);
  });
  const [items, setItems] = useState<InvoiceItem[]>(() => initialInvoice?.items.map((item) => ({ ...item })) ?? [blankItem()]);
  const [notes, setNotes] = useState(initialInvoice?.notes ?? "");
  const [templates, setTemplates] = useState<InvoiceTemplate[]>([]);
  const [templateId, setTemplateId] = useState(initialInvoice?.templateId ?? "");
  const [designConfig, setDesignConfig] = useState<DesignConfig>(() => ({
    ...designConfigFor(undefined, settings),
    ...(initialInvoice?.templateConfig ?? {}),
  }));
  const [tool, setTool] = useState<DesignerTool>("Templates");
  const [error, setError] = useState("");
  const [templateError, setTemplateError] = useState("");
  const [zoom, setZoom] = useState(0.82);
  const [fullScreen, setFullScreen] = useState(false);
  const [mobileView, setMobileView] = useState<"editor" | "preview">("editor");
  const [existingPhotos, setExistingPhotos] = useState<InvoicePhoto[]>([]);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<{ file: File; previewUrl: string }[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [photosLoading, setPhotosLoading] = useState(false);
  const photoPreviewUrls = useRef(new Set<string>());

  const customer = customers.find((entry) => entry.id === customerId);
  const recipient = customer ? {
    name: customer.name,
    company: customer.company,
    email: customer.email,
    phone: customer.phone,
    address: customer.address,
  } : {
    name: recipientName,
    company: recipientCompany,
    email: recipientEmail,
    phone: recipientPhone,
    address: recipientAddress,
  };
  const selectedTemplate = templates.find((template) => template.id === templateId);
  const accent = designConfig.primaryColor ?? "#315eea";
  const footerNote = designConfig.footerNote ?? "";
  const subtotalCents = useMemo(
    () => items.reduce((sum, item) => sum + Math.round(item.quantity * item.unitPriceCents), 0),
    [items],
  );
  const discountCents = items.reduce((sum, item) => sum + (item.discountCents ?? 0), 0);
  const taxCents = items.reduce((sum, item) => {
    const taxableCents = Math.max(0, Math.round(item.quantity * item.unitPriceCents) - (item.discountCents ?? 0));
    return sum + Math.round((taxableCents * (item.taxRateBps ?? taxRateBps)) / 10000);
  }, 0);
  const totalCents = items.reduce((sum, item) => {
    const lineSubtotalCents = Math.round(item.quantity * item.unitPriceCents);
    const taxableCents = Math.max(0, lineSubtotalCents - (item.discountCents ?? 0));
    return sum + taxableCents + Math.round((taxableCents * (item.taxRateBps ?? taxRateBps)) / 10000);
  }, 0);
  const hasInvalidItem = items.some((item) =>
    !item.description.trim()
    || !Number.isFinite(item.quantity)
    || item.quantity <= 0
    || !Number.isSafeInteger(item.unitPriceCents)
    || item.unitPriceCents < 0
    || !Number.isSafeInteger(item.discountCents ?? 0)
    || (item.discountCents ?? 0) < 0
    || (item.discountCents ?? 0) > Math.round(item.quantity * item.unitPriceCents)
    || (item.taxRateBps !== undefined && (!Number.isInteger(item.taxRateBps) || item.taxRateBps < 0 || item.taxRateBps > 10000)),
  );

  useEffect(() => {
    if (!serverMode) return;
    let active = true;
    apiRequest<InvoiceTemplate[]>("/invoice-templates").then((loaded) => {
      if (!active) return;
      setTemplates(loaded);
      const defaultTemplate = loaded.find((template) => template.isDefault);
      const currentTemplate = loaded.find((template) => template.id === initialInvoice?.templateId) ?? defaultTemplate;
      setTemplateId(currentTemplate?.id ?? "");
      setDesignConfig({
        ...designConfigFor(currentTemplate, settings),
        ...(initialInvoice?.templateConfig ?? {}),
      });
    }).catch((cause: unknown) => {
      if (active) setTemplateError(cause instanceof Error ? cause.message : "Could not load invoice templates.");
    });
    return () => { active = false; };
  }, [serverMode]);

  useEffect(() => {
    if (!serverMode || !isEditing || !initialInvoice) {
      setExistingPhotos([]);
      setRemovedPhotoIds([]);
      return;
    }
    let active = true;
    setPhotosLoading(true);
    loadInvoicePhotos(initialInvoice.id).then((photos) => {
      if (active) setExistingPhotos(photos);
    }).catch((cause: unknown) => {
      if (active) setPhotoError(cause instanceof Error ? cause.message : "Could not load invoice photos.");
    }).finally(() => {
      if (active) setPhotosLoading(false);
    });
    return () => { active = false; };
  }, [serverMode, isEditing, initialInvoice?.id]);

  useEffect(() => () => {
    photoPreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function updateItem(id: string, updates: Partial<InvoiceItem>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...updates } : item));
  }

  function selectProduct(productId: string, itemId: string) {
    const product = products.find((entry) => entry.id === productId);
    if (product) updateItem(itemId, {
      description: product.name,
      unitPriceCents: product.priceCents,
      taxRateBps: product.taxRateBps ?? undefined,
    });
  }

  function selectTemplate(template: InvoiceTemplate) {
    setTemplateId(template.id);
    setDesignConfig(designConfigFor(template, settings));
  }

  function selectPhotos(files: FileList | null) {
    setPhotoError("");
    if (!serverMode) {
      setPhotoError("Connect to your business workspace to attach invoice photos.");
      return;
    }
    const availableSlots = maxPhotosPerInvoice - existingPhotos.length + removedPhotoIds.length - newPhotos.length;
    const selected = Array.from(files ?? []);
    const accepted: File[] = [];
    for (const file of selected) {
      if (file.type !== "image/png" && file.type !== "image/jpeg") {
        setPhotoError("Invoice photos must be PNG or JPEG images.");
      } else if (file.size === 0 || file.size > maxInvoicePhotoBytes) {
        setPhotoError("Each invoice photo must be smaller than 2 MB.");
      } else if (accepted.length >= availableSlots) {
        setPhotoError(`An invoice can have at most ${maxPhotosPerInvoice} photos.`);
      } else {
        accepted.push(file);
      }
    }
    setNewPhotos((current) => [...current, ...accepted.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      photoPreviewUrls.current.add(previewUrl);
      return { file, previewUrl };
    })]);
  }

  function removeNewPhoto(previewUrl: string) {
    URL.revokeObjectURL(previewUrl);
    photoPreviewUrls.current.delete(previewUrl);
    setNewPhotos((current) => current.filter((photo) => photo.previewUrl !== previewUrl));
  }

  function save(isDraft: boolean) {
    if (saveCustomerToList && !customer && !recipientName.trim()) {
      setError("Enter a recipient name before saving these details to the Customer List.");
      return;
    }
    if (!customer && recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      setError("Enter a valid recipient email address.");
      return;
    }
    if (hasInvalidItem) {
      setError("Check each item’s description, quantity, price, discount, and VAT rate.");
      return;
    }
    if (!isDraft && totalCents <= 0) {
      setError("An issued invoice must have a total greater than zero.");
      return;
    }
    onSave({
      id: isEditing && initialInvoice ? initialInvoice.id : makeId("invoice"),
      number: isEditing && initialInvoice ? initialInvoice.number : invoiceNumber,
      customerId: customer?.id ?? null,
      customerName: recipient.name,
      customerEmail: recipient.email,
      customerCompany: recipient.company,
      customerPhone: recipient.phone,
      customerAddress: recipient.address,
      saveCustomerToList: saveCustomerToList && !customer,
      issueDate,
      dueDate,
      items,
      subtotalCents,
      discountCents,
      taxRateBps,
      taxCents,
      totalCents,
      amountPaidCents: 0,
      currency,
      notes,
      templateId: templateId || null,
      templateName: selectedTemplate?.name ?? null,
      templateConfig: designConfig,
      isDraft,
    }, newPhotos.map(({ file }) => file), removedPhotoIds);
  }

  const toolContent = tool === "Templates" ? (
    <div className="designer-template-list">
      {templates.map((template) => (
        <button
          className={`designer-template-option ${template.id === templateId ? "designer-template-selected" : ""}`}
          key={template.id}
          type="button"
          aria-pressed={template.id === templateId}
          onClick={() => selectTemplate(template)}
        >
          <span className="designer-template-thumb" style={{ "--template-accent": template.config.primaryColor ?? "#315eea" } as React.CSSProperties}>
            <i /><i /><i /><b />
          </span>
          <span><strong>{template.name}</strong><small>{template.isDefault ? "Business default" : "Saved design"}</small></span>
          <span className="designer-template-color" style={{ backgroundColor: template.config.primaryColor ?? "#315eea" }} />
        </button>
      ))}
      {templates.length === 0 && (
        <p className="designer-hint">
          {serverMode ? "No saved templates are available yet. The business default will be used." : "Choose a saved business template when connected to your workspace."}
        </p>
      )}
      {templateError && <p className="inline-error" role="alert">{templateError}</p>}
      <button className="designer-settings-link" type="button" onClick={onManageBranding}>Manage saved invoice templates</button>
    </div>
  ) : tool === "Layout" ? (
    <div className="designer-choice-list">
      {(["classic", "centered", "compact", "modern"] as const).map((layout) => (
        <button key={layout} type="button" className={`designer-choice-option ${designConfig.layout === layout ? "designer-choice-selected" : ""}`} aria-pressed={designConfig.layout === layout} onClick={() => setDesignConfig((current) => ({ ...current, layout }))}>
          <span className={`designer-layout-thumb layout-thumb-${layout}`}><i /><i /><i /></span>
          <span><strong>{layout[0].toUpperCase() + layout.slice(1)}</strong><small>{layout === "modern" ? "Colour block header" : layout === "centered" ? "Centered brand layout" : layout === "compact" ? "Compact details" : "Classic business layout"}</small></span>
        </button>
      ))}
    </div>
  ) : tool === "Colours" ? (
    <div className="designer-color-controls">
      {([
        ["primaryColor", "Primary colour"],
        ["tableHeaderColor", "Table heading"],
        ["totalColor", "Total highlight"],
      ] as const).map(([field, label]) => (
        <label className="designer-color-field" key={field}>
          <span>{label}</span>
          <input type="color" value={designConfig[field] ?? "#315eea"} onChange={(event) => setDesignConfig((current) => ({ ...current, [field]: event.target.value }))} />
        </label>
      ))}
    </div>
  ) : tool === "Background" ? (
    <div className="designer-background-controls">
      <p className="designer-hint">Choose a subtle page colour. It is included in the downloaded PDF.</p>
      <div className="designer-background-swatches">
        {[["#ffffff", "White"], ["#fcf8f2", "Warm"], ["#f3f7fa", "Cool"], ["#f2f7f2", "Soft green"]].map(([color, label]) => (
          <button key={color} type="button" className={designConfig.backgroundColor === color ? "designer-background-selected" : ""} aria-pressed={designConfig.backgroundColor === color} onClick={() => setDesignConfig((current) => ({ ...current, backgroundColor: color }))}>
            <span style={{ backgroundColor: color }} /><strong>{label}</strong>
          </button>
        ))}
      </div>
      <label className="designer-color-field"><span>Custom page colour</span><input type="color" value={designConfig.backgroundColor ?? "#ffffff"} onChange={(event) => setDesignConfig((current) => ({ ...current, backgroundColor: event.target.value }))} /></label>
    </div>
  ) : tool === "Shapes" ? (
    <div className="designer-shape-controls">
      <p className="designer-hint">Add a restrained accent to the invoice header.</p>
      {([
        ["none", "None"],
        ["top-rule", "Top rule"],
        ["corner", "Corner accent"],
      ] as const).map(([shape, label]) => (
        <button key={shape} type="button" className={`designer-shape-option ${designConfig.shape === shape ? "designer-choice-selected" : ""}`} aria-pressed={designConfig.shape === shape} onClick={() => setDesignConfig((current) => ({ ...current, shape }))}>
          <span className={`designer-shape-swatch designer-shape-swatch-${shape}`} style={{ "--invoice-accent": accent } as React.CSSProperties} />
          <strong>{label}</strong>
        </button>
      ))}
    </div>
  ) : tool === "Assets" ? (
    <div className="designer-tool-copy">
      <p>Business signature and stamp are included in saved invoices and generated PDFs. Upload or replace them in business settings.</p>
      <div className="designer-asset-pair">
        {settings.signatureUrl ? <img className="designer-asset-preview" src={settings.signatureUrl} alt="Business signature" /> : <div className="designer-empty-asset"><ImagePlus size={23} /><span>No signature uploaded</span></div>}
        {settings.stampUrl ? <img className="designer-asset-preview" src={settings.stampUrl} alt="Business stamp" /> : <div className="designer-empty-asset"><ImagePlus size={23} /><span>No stamp uploaded</span></div>}
      </div>
      <button className="designer-settings-link" type="button" onClick={onManageBranding}>Manage business assets</button>
    </div>
  ) : tool === "Photos" ? (
    <div className="designer-tool-copy">
      <p>Attach up to {maxPhotosPerInvoice} PNG or JPEG photos (2 MB each). They are added after the invoice details in its PDF. Duplicated invoices do not copy invoice-specific photos.</p>
      <label className="designer-photo-picker">
        <span>{serverMode ? "Choose invoice photos" : "Photo uploads require a connected workspace"}</span>
        <input type="file" accept="image/png,image/jpeg" multiple disabled={!serverMode || photosLoading} onChange={(event) => { selectPhotos(event.target.files); event.target.value = ""; }} />
      </label>
      <span className="designer-photo-count">{existingPhotos.length - removedPhotoIds.length + newPhotos.length} of {maxPhotosPerInvoice} photos</span>
      {photosLoading && <span className="designer-letterhead-status">Loading saved invoice photos…</span>}
      <div className="designer-photo-list">
        {existingPhotos.filter((photo) => !removedPhotoIds.includes(photo.id)).map((photo) => (
          <div className="designer-photo-item" key={photo.id}>
            <img src={photo.url} alt={photo.name} />
            <span title={photo.name}>{photo.name}</span>
            <button type="button" className="designer-remove-item" aria-label={`Remove ${photo.name}`} onClick={() => setRemovedPhotoIds((current) => [...current, photo.id])}><Trash2 size={14} /></button>
          </div>
        ))}
        {newPhotos.map(({ file, previewUrl }) => (
          <div className="designer-photo-item" key={previewUrl}>
            <img src={previewUrl} alt={`Preview of ${file.name}`} />
            <span title={file.name}>{file.name}</span>
            <button type="button" className="designer-remove-item" aria-label={`Remove ${file.name}`} onClick={() => removeNewPhoto(previewUrl)}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      {photoError && <p className="inline-error" role="alert">{photoError}</p>}
      {isEditing && <p className="designer-hint">Saved photos can only be changed while this invoice is a draft.</p>}
      <label className="designer-logo-toggle"><input type="checkbox" checked={designConfig.showLogo !== false} onChange={(event) => setDesignConfig((current) => ({ ...current, showLogo: event.target.checked }))} /><span>Show business logo on this invoice</span></label>
      {settings.logoUrl
        ? <img className="designer-asset-preview" src={settings.logoUrl} alt="Current business logo" />
        : <div className="designer-empty-asset"><ImagePlus size={23} /><span>No business logo added</span></div>}
      {settings.letterheadUrl && <span className="designer-letterhead-status">Letterhead is enabled for generated PDFs.</span>}
      <button className="designer-settings-link" type="button" onClick={onManageBranding}>Manage business logo and letterhead</button>
    </div>
  ) : null;

  return (
    <div className={page ? "invoice-designer-page" : "invoice-designer-backdrop"}>
      <section className={`invoice-designer ${mobileView === "preview" ? "designer-mobile-preview" : ""} ${fullScreen ? "designer-fullscreen-preview" : ""}`} aria-label="Invoice designer">
        <header className="designer-header">
          <button type="button" className="designer-back" aria-label="Close invoice designer" onClick={onClose}><ArrowLeft size={17} /></button>
          <div className="designer-heading"><strong>{isEditing ? "Edit draft invoice" : initialInvoice ? "Duplicate invoice" : "Create invoice"}</strong><span>Design and preview your invoice</span></div>
          <div className="designer-header-actions">
            <button type="button" className="designer-mobile-toggle" onClick={() => setMobileView((current) => current === "editor" ? "preview" : "editor")}>
              {mobileView === "editor" ? "Preview" : "Edit invoice"}
            </button>
            <button type="button" className="designer-icon-button" aria-label={fullScreen ? "Exit full screen preview" : "Full screen preview"} onClick={() => setFullScreen((current) => !current)}>
              {fullScreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          </div>
        </header>

        <div className="designer-workspace">
          <aside className="designer-tools">
            <nav aria-label="Invoice design tools">
              {tools.map(({ name, icon: Icon }) => (
                <button key={name} type="button" className={tool === name ? "designer-tool-active" : ""} aria-pressed={tool === name} onClick={() => setTool(name)}>
                  <Icon size={17} /><span>{name}</span>
                </button>
              ))}
            </nav>
            <div className="designer-tool-panel">
              <span className="designer-panel-eyebrow">CUSTOMIZE</span>
              <h2>{tool}</h2>
              {toolContent}
            </div>
          </aside>

          <main className="designer-editor">
            <div className="designer-section-heading"><div><span>INVOICE DETAILS</span><h2>Build your invoice</h2></div><span className="designer-draft-indicator">Unsaved draft</span></div>
            <div className="designer-form-section">
              <h3>Customer & dates</h3>
              <div className="designer-fields">
                <label className="field designer-customer-field"><span>Select existing customer (optional)</span>
                  <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                    <option value="">No customer selected</option>
                    {customers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.company ? ` · ${entry.company}` : ""}</option>)}
                  </select>
                </label>
                <label className="field"><span>Invoice number</span><input value={invoiceNumber} readOnly /></label>
                <label className="field"><span>Issue date</span><input type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} required /></label>
                <label className="field"><span>Due date</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} required /></label>
              </div>
              {!customer && <div className="designer-recipient-fields">
                <p>Enter recipient details manually, or leave them blank for a walk-in invoice.</p>
                <div className="designer-fields">
                  <label className="field"><span>Recipient name (optional)</span><input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></label>
                  <label className="field"><span>Company (optional)</span><input value={recipientCompany} onChange={(event) => setRecipientCompany(event.target.value)} /></label>
                  <label className="field"><span>Email (optional)</span><input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} /></label>
                  <label className="field"><span>Phone (optional)</span><input value={recipientPhone} onChange={(event) => setRecipientPhone(event.target.value)} /></label>
                  <label className="field"><span>Billing address (optional)</span><input value={recipientAddress} onChange={(event) => setRecipientAddress(event.target.value)} /></label>
                </div>
                <label className="designer-save-customer"><input type="checkbox" checked={saveCustomerToList} onChange={(event) => setSaveCustomerToList(event.target.checked)} /><span>Save these details to Customer List</span></label>
              </div>}
              {customer && <div className="designer-customer-summary"><strong>{recipient.company || recipient.name}</strong><span>{[recipient.company ? recipient.name : "", recipient.email, recipient.phone, recipient.address].filter(Boolean).join(" · ")}</span></div>}
            </div>

            <div className="designer-form-section designer-items-section">
              <div className="designer-section-title"><div><h3>Items & services</h3><span>{taxRateBps / 100}% VAT</span></div><span>{items.length} item{items.length === 1 ? "" : "s"}</span></div>
              <div className="designer-items-head"><span>Description</span><span>Qty</span><span>Unit price</span><span>Amount</span><span /></div>
              <div className="designer-item-list">
                {items.map((item) => (
                  <div className="designer-item-row" key={item.id}>
                    <div className="designer-item-description">
                      <label className="field"><span className="designer-mobile-label">Description</span>
                        <input value={item.description} onChange={(event) => updateItem(item.id, { description: event.target.value })} placeholder="What are you billing for?" required />
                      </label>
                      <label className="field"><span>Discount ({currency})</span>
                        <input type="number" min="0" max={(item.quantity * item.unitPriceCents / 100).toFixed(2)} step="0.01" value={((item.discountCents ?? 0) / 100).toFixed(2)} onChange={(event) => updateItem(item.id, { discountCents: Math.round(Number(event.target.value) * 100) })} />
                      </label>
                      <label className="field"><span>VAT (%)</span>
                        <input type="number" min="0" max="100" step="0.01" placeholder={(taxRateBps / 100).toFixed(2)} value={item.taxRateBps === undefined ? "" : (item.taxRateBps / 100).toFixed(2)} onChange={(event) => updateItem(item.id, { taxRateBps: event.target.value === "" ? undefined : Math.round(Number(event.target.value) * 100) })} />
                      </label>
                    </div>
                    <label className="field"><span className="designer-mobile-label">Qty</span>
                      <input type="number" min="0.01" step="0.01" value={item.quantity} onChange={(event) => updateItem(item.id, { quantity: Number(event.target.value) })} required />
                    </label>
                    <label className="field"><span className="designer-mobile-label">Unit price ({currency})</span>
                      <input type="number" min="0" step="0.01" value={(item.unitPriceCents / 100).toFixed(2)} onChange={(event) => updateItem(item.id, { unitPriceCents: Math.round(Number(event.target.value) * 100) })} required />
                    </label>
                    <output>{formatMoney(Math.max(0, Math.round(item.quantity * item.unitPriceCents) - (item.discountCents ?? 0)), currency)}</output>
                    <div className="designer-item-actions">
                      {products.length > 0 && <select aria-label="Choose a product" value="" onChange={(event) => selectProduct(event.target.value, item.id)}><option value="">Catalog</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>}
                      <button type="button" className="designer-remove-item" aria-label="Remove item" onClick={() => setItems((current) => current.length > 1 ? current.filter((entry) => entry.id !== item.id) : current)}><Trash2 size={15} /></button>
                    </div>
                  </div>
                ))}
              </div>
              <button className="designer-add-item" type="button" onClick={() => setItems((current) => [...current, blankItem()])}><Plus size={15} /> Add an item</button>
            </div>

            <div className="designer-form-section designer-notes-section">
              <label className="field"><span>Notes & payment instructions</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Add payment instructions or a note for your customer…" /></label>
            </div>
            {error && <p className="inline-error" role="alert">{error}</p>}
          </main>

          <aside className="designer-preview-panel" aria-label="Live invoice preview">
            <div className="designer-preview-toolbar">
              <div><span>LIVE PREVIEW</span><strong>A4 · {selectedTemplate?.name ?? "Business default"}</strong></div>
              <div className="designer-zoom-actions">
                <button type="button" className="designer-icon-button" aria-label="Zoom out" disabled={zoom <= 0.6} onClick={() => setZoom((current) => Math.max(0.6, Number((current - 0.1).toFixed(2))))}><ZoomOut size={15} /></button>
                <span>{Math.round(zoom * 100)}%</span>
                <button type="button" className="designer-icon-button" aria-label="Zoom in" disabled={zoom >= 1.4} onClick={() => setZoom((current) => Math.min(1.4, Number((current + 0.1).toFixed(2))))}><ZoomIn size={15} /></button>
              </div>
            </div>
            <div className="designer-preview-scroll">
              <div className="designer-paper-frame" style={{ width: `${595 * zoom}px`, height: `${842 * zoom}px` }}>
                <article className={`designer-paper invoice-preview-${designConfig.layout ?? settings.invoiceLayout ?? "classic"}`} style={{
                  transform: `scale(${zoom})`,
                  backgroundColor: designConfig.backgroundColor ?? "#ffffff",
                  "--invoice-accent": accent,
                  "--invoice-table-accent": designConfig.tableHeaderColor ?? "#172033",
                  "--invoice-total-accent": designConfig.totalColor ?? "#172033",
                } as React.CSSProperties}>
                  {designConfig.shape && designConfig.shape !== "none" && <span aria-hidden="true" className={`designer-paper-shape designer-paper-shape-${designConfig.shape}`} />}
                  <header className="designer-paper-header">
                    <div className="designer-paper-brand">
                      {settings.logoUrl && designConfig.showLogo !== false && <img src={settings.logoUrl} alt={`${settings.businessName} logo`} />}
                      <div><strong>{settings.businessName || "Your business"}</strong><span>{settings.address}</span><span>{[settings.email, settings.phone].filter(Boolean).join(" · ")}</span></div>
                    </div>
                    <div className="designer-paper-title"><span>INVOICE</span><strong>{invoiceNumber}</strong></div>
                  </header>
                  <div className="designer-paper-rule" />
                  <div className="designer-paper-meta">
                    <div><span>BILL TO</span><strong>{recipient.company || recipient.name || "Walk-in Customer"}</strong><p>{recipient.company ? recipient.name : ""}</p><p>{recipient.address}</p><p>{recipient.email}</p><p>{recipient.phone}</p></div>
                    <div><span>ISSUED</span><strong>{formatDate(issueDate)}</strong><span>DUE DATE</span><strong>{formatDate(dueDate)}</strong></div>
                  </div>
                  <table className="designer-paper-table">
                    <thead><tr><th style={{ backgroundColor: designConfig.tableHeaderColor ?? "#172033" }}>Description</th><th style={{ backgroundColor: designConfig.tableHeaderColor ?? "#172033" }}>Qty</th><th style={{ backgroundColor: designConfig.tableHeaderColor ?? "#172033" }}>Unit price</th><th style={{ backgroundColor: designConfig.tableHeaderColor ?? "#172033" }}>Amount</th></tr></thead>
                    <tbody>{items.map((item) => <tr key={item.id}><td>{item.description || "Invoice item"}{(item.discountCents ?? 0) > 0 && <small className="designer-paper-item-discount">Discount: -{formatMoney(item.discountCents ?? 0, currency)}</small>}{item.taxRateBps !== undefined && <small className="designer-paper-item-discount">VAT: {item.taxRateBps / 100}%</small>}</td><td>{item.quantity}</td><td>{formatMoney(item.unitPriceCents, currency)}</td><td>{formatMoney(Math.max(0, Math.round(item.quantity * item.unitPriceCents) - (item.discountCents ?? 0)), currency)}</td></tr>)}</tbody>
                  </table>
                  <div className="designer-paper-totals">
                    <div><span>Subtotal</span><strong>{formatMoney(subtotalCents, currency)}</strong></div>
                    {discountCents > 0 && <div><span>Discount</span><strong>-{formatMoney(discountCents, currency)}</strong></div>}
                    <div><span>VAT</span><strong>{formatMoney(taxCents, currency)}</strong></div>
                    <div className="designer-paper-grand-total" style={{ color: designConfig.totalColor ?? "#172033", borderColor: designConfig.totalColor ?? "#172033" }}><span>Total</span><strong style={{ color: designConfig.totalColor ?? "#172033" }}>{formatMoney(totalCents, currency)}</strong></div>
                    <div><span>Amount paid</span><strong>{formatMoney(0, currency)}</strong></div>
                    <div><span>Balance due</span><strong>{formatMoney(totalCents, currency)}</strong></div>
                  </div>
                  {notes && <div className="designer-paper-notes"><strong>Notes & payment instructions</strong><p>{notes}</p></div>}
                  {(settings.signatureUrl || settings.stampUrl) && <div className="designer-paper-business-assets">
                    {settings.signatureUrl && <div><img src={settings.signatureUrl} alt="Authorized signature" /><span>Authorized signature</span></div>}
                    {settings.stampUrl && <div><img src={settings.stampUrl} alt="Company stamp" /><span>Company stamp</span></div>}
                  </div>}
                  {footerNote && <footer>{footerNote}</footer>}
                </article>
              </div>
            </div>
          </aside>
        </div>

        <footer className="designer-footer">
          <button type="button" className="designer-cancel-button" onClick={onClose}>Cancel</button>
          <div>
            <button type="button" className="designer-draft-button" disabled={hasInvalidItem} onClick={() => save(true)}>{isEditing ? "Save changes" : "Save draft"}</button>
            <button type="button" className="designer-issue-button" disabled={hasInvalidItem || totalCents <= 0} onClick={() => save(false)}>{isEditing ? "Update & issue" : "Generate invoice"} <FileText size={15} /></button>
          </div>
        </footer>
      </section>
    </div>
  );
}
