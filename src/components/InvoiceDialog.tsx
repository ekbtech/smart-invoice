import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Circle, Download, Eye, FileText, ImagePlus, LayoutTemplate, Maximize2, Minimize2,
  Palette, Printer, Save, Search, Square, Trash2, X, ZoomIn, ZoomOut,
} from "lucide-react";
import type { Customer, Invoice, InvoiceItem, InvoicePhoto, Product, AppSettings } from "../types";
import { formatDate, formatMoney, makeId } from "../utils";
import {
  apiRequest, loadInvoicePhotos, removeBusinessInvoiceAsset, removeBusinessLogo,
  uploadBusinessInvoiceAsset, uploadBusinessLogo, updateBusinessSettings,
} from "../lib/api";
import InvoiceItemsGrid, { createBlankInvoiceItem } from "./InvoiceItemsGrid";
import type { ReactNode } from "react";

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
  canManageAssets?: boolean;
  onSettingsChange?: (settings: AppSettings) => void;
  onDownloadPdf?: (invoice: Invoice) => void;
  onClose: () => void;
  onManageBranding: () => void;
  onSave: (invoice: Invoice, newPhotos: File[], removedPhotoIds: string[], options?: { keepOpen?: boolean }) => void;
};

type InvoiceTemplate = {
  id: string;
  name: string;
  isDefault: boolean;
  config: NonNullable<Invoice["templateConfig"]>;
};

type DesignConfig = NonNullable<Invoice["templateConfig"]>;
type DesignerTool = "Templates" | "Layout" | "Assets" | "Shapes" | "Colours" | "Background" | "Photos";

const tools: { name: DesignerTool; icon: typeof LayoutTemplate }[] = [
  { name: "Templates", icon: LayoutTemplate },
  { name: "Layout", icon: FileText },
  { name: "Assets", icon: ImagePlus },
  { name: "Shapes", icon: Circle },
  { name: "Colours", icon: Palette },
  { name: "Background", icon: Square },
  { name: "Photos", icon: ImagePlus },
];

const defaultDesignConfig: DesignConfig = {
  primaryColor: "#315eea",
  footerNote: "",
  layout: "classic",
  backgroundColor: "#ffffff",
  tableHeaderColor: "#172033",
  totalColor: "#172033",
  pageSize: "a4",
  orientation: "portrait",
  margin: "normal",
  spacing: "comfortable",
  tableLayout: "standard",
  position: "left",
  shape: "none",
  showLogo: true,
};
const builtInTemplates: InvoiceTemplate[] = (["classic", "centered", "compact", "modern"] as const).map((layout) => ({
  id: `preset-${layout}`,
  name: `${layout[0].toUpperCase()}${layout.slice(1)}`,
  isDefault: false,
  config: { ...defaultDesignConfig, layout },
}));
const maxPhotosPerInvoice = 5;
const maxInvoicePhotoBytes = 2 * 1024 * 1024;
const allowedPageSizes = ["a4", "letter", "legal"] as const;
const pageDimensions = { a4: [595, 842], letter: [612, 792], legal: [612, 1008] } as const;

function designConfigFor(template: InvoiceTemplate | undefined, settings: AppSettings): DesignConfig {
  return {
    ...defaultDesignConfig,
    layout: settings.invoiceLayout ?? "classic",
    ...template?.config,
  };
}

function itemSubtotalCents(item: InvoiceItem) {
  return Math.round(Math.round(item.quantity * 1000) * item.unitPriceCents / 1000);
}

function readAsDataUrl(file: File, label: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error(`Could not read the business ${label} image.`));
    });
    reader.addEventListener("error", () => reject(new Error(`Could not read the business ${label} image.`)));
    reader.readAsDataURL(file);
  });
}

function DesignerPopup({ title, subtitle, onClose, actions, children }: {
  title: string;
  subtitle: string;
  onClose: () => void;
  actions: ReactNode;
  children: ReactNode;
}) {
  const popupRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    popupRef.current?.querySelector<HTMLElement>("[autofocus], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)")?.focus();
    return () => previousFocus?.focus();
  }, []);

  return (
    <div className="designer-popup-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section
        ref={popupRef}
        className="designer-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="designer-popup-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
            return;
          }
          if (event.key !== "Tab") return;
          const focusable = [...(popupRef.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
          ) ?? [])];
          if (focusable.length === 0) return;
          if (event.shiftKey && document.activeElement === focusable[0]) {
            event.preventDefault();
            focusable.at(-1)?.focus();
          } else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
            event.preventDefault();
            focusable[0].focus();
          }
        }}
      >
        <header className="designer-popup-header">
          <div><h2 id="designer-popup-title">{title}</h2><p>{subtitle}</p></div>
          <button type="button" className="designer-icon-button" aria-label="Close popup" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="designer-popup-content">{children}</div>
        <footer className="designer-popup-footer">{actions}</footer>
      </section>
    </div>
  );
}

export default function InvoiceDialog({
  customers, products, settings, currency: defaultCurrency, taxRateBps, invoiceNumber, serverMode, initialInvoice, isEditing = false, page = false,
  canManageAssets = false, onSettingsChange, onDownloadPdf, onClose, onManageBranding, onSave,
}: Props) {
  const [currency, setCurrency] = useState(initialInvoice?.currency ?? defaultCurrency);
  const [terms, setTerms] = useState(initialInvoice?.terms ?? "");
  const [stage, setStage] = useState<"edit" | "design">("edit");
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
  const [items, setItems] = useState<InvoiceItem[]>(() => initialInvoice?.items.map((item) => ({ ...item, unit: item.unit ?? "unit" })) ?? [createBlankInvoiceItem()]);
  const [notes, setNotes] = useState(initialInvoice?.notes ?? "");
  const [templates, setTemplates] = useState<InvoiceTemplate[]>([]);
  const [templateId, setTemplateId] = useState(initialInvoice?.templateId ?? `preset-${initialInvoice?.templateConfig?.layout ?? settings.invoiceLayout ?? "classic"}`);
  const [designConfig, setDesignConfig] = useState<DesignConfig>(() => ({
    ...designConfigFor(builtInTemplates.find((template) => template.id === `preset-${settings.invoiceLayout ?? "classic"}`), settings),
    ...(initialInvoice?.templateConfig ?? {}),
  }));
  const [section, setSection] = useState<DesignerTool>("Templates");
  const [settingsModal, setSettingsModal] = useState<DesignerTool | null>(null);
  const [settingsSnapshot, setSettingsSnapshot] = useState<{ config: DesignConfig; templateId: string } | null>(null);
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateCategory, setTemplateCategory] = useState("all");
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItem, setNewItem] = useState<InvoiceItem>(() => createBlankInvoiceItem());
  const [assetBusy, setAssetBusy] = useState(false);
  const [assetError, setAssetError] = useState("");
  const [assetNotice, setAssetNotice] = useState("");
  const logoInput = useRef<HTMLInputElement>(null);
  const signatureInput = useRef<HTMLInputElement>(null);
  const stampInput = useRef<HTMLInputElement>(null);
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
  const selectedTemplate = [...templates, ...builtInTemplates].find((template) => template.id === templateId);
  const templateChoices = [...builtInTemplates, ...templates];
  const filteredTemplates = templateChoices.filter((template) => {
    const matchesSearch = `${template.name} ${template.config.layout ?? ""}`.toLowerCase().includes(templateSearch.trim().toLowerCase());
    const matchesCategory = templateCategory === "all" || (template.config.layout ?? "classic") === templateCategory;
    return matchesSearch && matchesCategory;
  });
  const accent = designConfig.primaryColor ?? "#315eea";
  const footerNote = designConfig.footerNote ?? "";
  const [basePaperWidth, basePaperHeight] = pageDimensions[designConfig.pageSize ?? "a4"];
  const paperWidth = designConfig.orientation === "landscape" ? basePaperHeight : basePaperWidth;
  const paperHeight = designConfig.orientation === "landscape" ? basePaperWidth : basePaperHeight;
  const paperMargin = designConfig.margin === "narrow" ? 27 : designConfig.margin === "wide" ? 58 : 43;
  const subtotalCents = useMemo(
    () => items.reduce((sum, item) => sum + itemSubtotalCents(item), 0),
    [items],
  );
  const discountCents = items.reduce((sum, item) => sum + (item.discountCents ?? 0), 0);
  const taxCents = items.reduce((sum, item) => {
    const taxableCents = Math.max(0, itemSubtotalCents(item) - (item.discountCents ?? 0));
    return sum + Math.round((taxableCents * (item.taxRateBps ?? taxRateBps)) / 10000);
  }, 0);
  const totalCents = items.reduce((sum, item) => {
    const taxableCents = Math.max(0, itemSubtotalCents(item) - (item.discountCents ?? 0));
    return sum + taxableCents + Math.round((taxableCents * (item.taxRateBps ?? taxRateBps)) / 10000);
  }, 0);
  const hasInvalidItem = items.some((item) =>
    !item.description.trim()
    || !item.unit?.trim()
    || !Number.isFinite(item.quantity)
    || item.quantity <= 0
    || !Number.isSafeInteger(item.unitPriceCents)
    || item.unitPriceCents < 0
    || !Number.isSafeInteger(item.discountCents ?? 0)
    || (item.discountCents ?? 0) < 0
    || (item.discountCents ?? 0) > itemSubtotalCents(item)
    || (item.taxRateBps !== undefined && (!Number.isInteger(item.taxRateBps) || item.taxRateBps < 0 || item.taxRateBps > 10000)),
  );
  const hasInvalidDraftAmounts = items.some((item) =>
    !Number.isFinite(item.quantity)
    || item.quantity < 0
    || item.quantity > 1_000_000
    || !Number.isInteger(item.quantity * 1000)
    || !Number.isSafeInteger(item.unitPriceCents)
    || item.unitPriceCents < 0
    || !Number.isSafeInteger(item.discountCents ?? 0)
    || (item.discountCents ?? 0) < 0
    || (item.discountCents ?? 0) > itemSubtotalCents(item)
    || (item.taxRateBps !== undefined && (!Number.isInteger(item.taxRateBps) || item.taxRateBps < 0 || item.taxRateBps > 10000)),
  );

  useEffect(() => {
    if (!serverMode) return;
    let active = true;
    apiRequest<InvoiceTemplate[]>("/invoice-templates").then((loaded) => {
      if (!active) return;
      setTemplates(loaded);
      const defaultTemplate = loaded.find((template) => template.isDefault);
      const currentTemplate = loaded.find((template) => template.id === initialInvoice?.templateId) ?? defaultTemplate
        ?? builtInTemplates.find((template) => template.id === `preset-${settings.invoiceLayout ?? "classic"}`)
        ?? builtInTemplates[0];
      setTemplateId(currentTemplate.id);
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

  function selectProduct(productId: string) {
    const product = products.find((entry) => entry.id === productId);
    if (product) setNewItem((item) => ({
      ...item,
      productId: product.id,
      description: product.name,
      unit: product.unitOfMeasure || "unit",
      unitPriceCents: product.priceCents,
      taxRateBps: product.taxRateBps ?? undefined,
    }));
  }

  function selectTemplate(template: InvoiceTemplate) {
    setTemplateId(template.id);
    setDesignConfig({ ...defaultDesignConfig, ...designConfigFor(template, settings) });
  }

  function openSettingsModal(next: DesignerTool) {
    setSettingsSnapshot({ config: { ...designConfig }, templateId });
    setSettingsModal(next);
    setTemplateSearch("");
    setTemplateCategory("all");
  }

  function cancelSettingsModal() {
    if (settingsSnapshot) {
      setDesignConfig(settingsSnapshot.config);
      setTemplateId(settingsSnapshot.templateId);
    }
    setSettingsSnapshot(null);
    setSettingsModal(null);
  }

  function applySettingsModal() {
    setSettingsSnapshot(null);
    setSettingsModal(null);
  }

  function chooseDesignerSection(name: DesignerTool) {
    setSection(name);
    openSettingsModal(name);
  }

  function addItemFromPopup() {
    if (!newItem.description.trim()) {
      setError("Enter an item description.");
      return;
    }
    if (!Number.isFinite(newItem.quantity) || newItem.quantity <= 0 || !newItem.unit?.trim()) {
      setError("Enter a valid quantity and unit.");
      return;
    }
    if (!Number.isSafeInteger(newItem.unitPriceCents) || newItem.unitPriceCents < 0
      || !Number.isSafeInteger(newItem.discountCents ?? 0) || (newItem.discountCents ?? 0) < 0
      || (newItem.discountCents ?? 0) > itemSubtotalCents(newItem)) {
      setError("Enter a valid price and discount.");
      return;
    }
    if (newItem.taxRateBps !== undefined && (!Number.isInteger(newItem.taxRateBps) || newItem.taxRateBps < 0 || newItem.taxRateBps > 10000)) {
      setError("VAT must be between 0% and 100%.");
      return;
    }
    if (items.length >= 100) {
      setError("An invoice can have up to 100 items.");
      return;
    }
    setItems((current) => [...current, newItem]);
    setNewItem(createBlankInvoiceItem());
    setError("");
    setAddItemOpen(false);
  }

  async function saveBusinessAsset(asset: "logo" | "signature" | "stamp", file?: File) {
    if (!file) return;
    setAssetError("");
    setAssetNotice("");
    if (!canManageAssets) {
      setAssetError("Only a business owner or administrator can change invoice assets.");
      return;
    }
    const maxBytes = asset === "logo" ? 2 * 1024 * 1024 : 512 * 1024;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setAssetError("Choose a PNG or JPEG image.");
      return;
    }
    if (file.size === 0 || file.size > maxBytes) {
      setAssetError(asset === "logo" ? "The logo must be smaller than 2 MB." : "A signature or stamp image must be smaller than 512 KB.");
      return;
    }
    if (asset === "logo" && (![settings.businessName, settings.email, settings.phone, settings.address].every((value) => value.trim())
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email))) {
      setAssetError("Enter your business name, valid email, phone number, and address before uploading a logo.");
      return;
    }
    setAssetBusy(true);
    try {
      if (asset === "logo") {
        if (serverMode) {
          await updateBusinessSettings(settings);
          const result = await uploadBusinessLogo(file);
          onSettingsChange?.({ ...settings, logoUrl: `${result.logoUrl}?v=${Date.now()}`, letterheadUrl: null, letterheadMimeType: null });
        } else {
          onSettingsChange?.({ ...settings, logoUrl: await readAsDataUrl(file, "logo"), letterheadUrl: null, letterheadMimeType: null });
        }
      } else {
        const urlKey = asset === "signature" ? "signatureUrl" : "stampUrl";
        const mimeKey = asset === "signature" ? "signatureMimeType" : "stampMimeType";
        const assetUrl = serverMode
          ? `${(await uploadBusinessInvoiceAsset(asset, file)).assetUrl}?v=${Date.now()}`
          : await readAsDataUrl(file, asset);
        onSettingsChange?.({ ...settings, [urlKey]: assetUrl, [mimeKey]: file.type });
      }
      setAssetNotice(`Business ${asset} updated.`);
    } catch (cause) {
      setAssetError(cause instanceof Error ? cause.message : `Could not save your business ${asset}.`);
    } finally {
      setAssetBusy(false);
      const input = asset === "logo" ? logoInput.current : asset === "signature" ? signatureInput.current : stampInput.current;
      if (input) input.value = "";
    }
  }

  async function removeBusinessAsset(asset: "logo" | "signature" | "stamp") {
    if (!canManageAssets) {
      setAssetError("Only a business owner or administrator can change invoice assets.");
      return;
    }
    setAssetError("");
    setAssetNotice("");
    setAssetBusy(true);
    try {
      if (serverMode) {
        if (asset === "logo") await removeBusinessLogo();
        else await removeBusinessInvoiceAsset(asset);
      }
      if (asset === "logo") onSettingsChange?.({ ...settings, logoUrl: null });
      else if (asset === "signature") onSettingsChange?.({ ...settings, signatureUrl: null, signatureMimeType: null });
      else onSettingsChange?.({ ...settings, stampUrl: null, stampMimeType: null });
      setAssetNotice(`Business ${asset} removed.`);
    } catch (cause) {
      setAssetError(cause instanceof Error ? cause.message : `Could not remove your business ${asset}.`);
    } finally {
      setAssetBusy(false);
    }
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

  function invoiceData(isDraft: boolean): Invoice {
    return {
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
      terms,
      templateId: templateId && !templateId.startsWith("preset-") ? templateId : null,
      templateName: selectedTemplate?.name ?? null,
      templateConfig: designConfig,
      isDraft,
    };
  }

  function save(isDraft: boolean, keepOpen = false) {
    if (saveCustomerToList && !customer && !recipientName.trim()) {
      setError("Enter a recipient name before saving these details to the Customer List.");
      return;
    }
    if (!customer && recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      setError("Enter a valid recipient email address.");
      return;
    }
    if (!isDraft && hasInvalidItem) {
      setError("Check each item’s description, quantity, price, discount, and VAT rate.");
      return;
    }
    if (!isDraft && totalCents <= 0) {
      setError("An issued invoice must have a total greater than zero.");
      return;
    }
    onSave(invoiceData(isDraft), newPhotos.map(({ file }) => file), removedPhotoIds, { keepOpen });
  }

  function previewInvoice() {
    setError("");
    if (saveCustomerToList && !customer && !recipientName.trim()) {
      setError("Enter a recipient name before saving these details to the Customer List.");
      return;
    }
    if (!customer && recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      setError("Enter a valid recipient email address.");
      return;
    }
    if (hasInvalidItem) {
      setError("Check each item’s description, quantity, price, discount, and VAT rate before previewing.");
      return;
    }
    if (totalCents <= 0) {
      setError("Add at least one invoice item with a total greater than zero before previewing.");
      return;
    }
    setStage("design");
  }

  function downloadCurrentInvoice() {
    if (!isEditing || !initialInvoice) {
      setError("Save Design before downloading the invoice PDF.");
      return;
    }
    setError("");
    if (serverMode) onDownloadPdf?.(invoiceData(true));
    else window.print();
  }

  const settingsModalContent = settingsModal === "Templates" ? (
    <>
      <div className="designer-template-filters">
        <label className="designer-template-search"><Search size={15} /><input value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} placeholder="Search templates…" aria-label="Search templates" /></label>
        <label className="field"><span>Category</span><select value={templateCategory} onChange={(event) => setTemplateCategory(event.target.value)}>
          <option value="all">All categories</option>
          {(["classic", "centered", "compact", "modern"] as const).map((category) => <option key={category} value={category}>{category[0].toUpperCase() + category.slice(1)}</option>)}
        </select></label>
      </div>
      <div className="designer-template-gallery">
        {filteredTemplates.map((template) => (
          <button
            className={`designer-template-option ${template.id === templateId ? "designer-template-selected" : ""}`}
            key={template.id}
            type="button"
            aria-pressed={template.id === templateId}
            onClick={() => selectTemplate(template)}
          >
            <span className={`designer-template-thumb invoice-preview-${template.config.layout ?? "classic"}`} style={{ "--template-accent": template.config.primaryColor ?? "#315eea" } as React.CSSProperties}>
              <i /><i /><i /><b />
            </span>
            <span><strong>{template.name}</strong><small>{template.isDefault ? "Business default" : template.id.startsWith("preset-") ? "Built-in preset" : "Saved design"}</small></span>
            <span className="designer-template-color" style={{ backgroundColor: template.config.primaryColor ?? "#315eea" }} />
          </button>
        ))}
        {filteredTemplates.length === 0 && <p className="designer-hint">No templates match your search. Try another name or category.</p>}
      </div>
      {templateError && <p className="inline-error" role="alert">{templateError}</p>}
      <div className={`designer-template-live-preview invoice-preview-${designConfig.layout ?? "classic"}`} style={{ "--invoice-accent": accent } as React.CSSProperties}>
        {settings.logoUrl && designConfig.showLogo !== false && <img src={settings.logoUrl} alt="" />}
        <span><strong>{settings.businessName || "Your business"}</strong><small>INVOICE · {invoiceNumber}</small></span>
        <b>{selectedTemplate?.name ?? "Business default"}</b>
      </div>
      <button className="designer-settings-link" type="button" onClick={onManageBranding}>Manage saved invoice templates</button>
    </>
  ) : settingsModal === "Layout" ? (
    <div className="designer-layout-settings">
      <div className="designer-choice-list">
        {(["classic", "centered", "compact", "modern"] as const).map((layout) => (
          <button key={layout} type="button" className={`designer-choice-option ${designConfig.layout === layout ? "designer-choice-selected" : ""}`} aria-pressed={designConfig.layout === layout} onClick={() => setDesignConfig((current) => ({ ...current, layout }))}>
            <span className={`designer-layout-thumb layout-thumb-${layout}`}><i /><i /><i /></span>
            <span><strong>{layout[0].toUpperCase() + layout.slice(1)}</strong><small>{layout === "modern" ? "Colour block header" : layout === "centered" ? "Centered brand layout" : layout === "compact" ? "Compact details" : "Classic business layout"}</small></span>
          </button>
        ))}
      </div>
      <div className="designer-layout-fields">
        <label className="field"><span>Page size</span><select value={designConfig.pageSize ?? "a4"} onChange={(event) => setDesignConfig((current) => ({ ...current, pageSize: event.target.value as DesignConfig["pageSize"] }))}>
          {allowedPageSizes.map((size) => <option key={size} value={size}>{size.toUpperCase()}</option>)}
        </select></label>
        <label className="field"><span>Orientation</span><select value={designConfig.orientation ?? "portrait"} onChange={(event) => setDesignConfig((current) => ({ ...current, orientation: event.target.value as DesignConfig["orientation"] }))}>
          <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
        </select></label>
        <label className="field"><span>Margins</span><select value={designConfig.margin ?? "normal"} onChange={(event) => setDesignConfig((current) => ({ ...current, margin: event.target.value as DesignConfig["margin"] }))}>
          <option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option>
        </select></label>
        <label className="field"><span>Spacing</span><select value={designConfig.spacing ?? "comfortable"} onChange={(event) => setDesignConfig((current) => ({ ...current, spacing: event.target.value as DesignConfig["spacing"] }))}>
          <option value="compact">Compact</option><option value="comfortable">Comfortable</option><option value="spacious">Spacious</option>
        </select></label>
        <label className="field"><span>Table layout</span><select value={designConfig.tableLayout ?? "standard"} onChange={(event) => setDesignConfig((current) => ({ ...current, tableLayout: event.target.value as DesignConfig["tableLayout"] }))}>
          <option value="standard">Standard grid</option><option value="striped">Alternating rows</option><option value="minimal">Minimal lines</option>
        </select></label>
        <label className="field"><span>Content positioning</span><select value={designConfig.position ?? "left"} onChange={(event) => setDesignConfig((current) => ({ ...current, position: event.target.value as DesignConfig["position"] }))}>
          <option value="left">Left aligned</option><option value="center">Centered</option><option value="right">Right aligned</option>
        </select></label>
      </div>
    </div>
  ) : settingsModal === "Assets" ? (
    <div className="designer-assets-settings">
      <p className="designer-hint">These business assets are reused on newly generated invoices. Uploads are saved to the active business workspace.</p>
      {([
        ["logo", settings.logoUrl, "Business logo"],
        ["signature", settings.signatureUrl, "Authorized signature"],
        ["stamp", settings.stampUrl, "Company stamp"],
      ] as const).map(([asset, url, label]) => (
        <div className="designer-asset-card" key={asset}>
          <div className="designer-asset-card-preview">{url ? <img src={url} alt={label} /> : <span><ImagePlus size={22} />No asset uploaded</span>}</div>
          <div className="designer-asset-card-actions">
            <strong>{label}</strong>
            <input
              ref={asset === "logo" ? logoInput : asset === "signature" ? signatureInput : stampInput}
              className="visually-hidden-file"
              type="file"
              accept="image/png,image/jpeg"
              aria-label={`Upload ${label.toLowerCase()}`}
              disabled={assetBusy || !canManageAssets}
              onChange={(event) => void saveBusinessAsset(asset, event.target.files?.[0])}
            />
            <button type="button" className="button button-secondary" disabled={assetBusy || !canManageAssets} onClick={() => (asset === "logo" ? logoInput : asset === "signature" ? signatureInput : stampInput).current?.click()}>
              <ImagePlus size={14} /> {url ? "Replace" : "Upload"}
            </button>
            {url && <button type="button" className="designer-settings-link" disabled={assetBusy || !canManageAssets} onClick={() => void removeBusinessAsset(asset)}>Remove</button>}
          </div>
        </div>
      ))}
      <label className="designer-logo-toggle"><input type="checkbox" checked={designConfig.showLogo !== false} onChange={(event) => setDesignConfig((current) => ({ ...current, showLogo: event.target.checked }))} /><span>Show business logo on this invoice</span></label>
      {settings.letterheadUrl && <span className="designer-letterhead-status">A business letterhead is enabled for generated PDFs.</span>}
      <button className="designer-settings-link" type="button" onClick={onManageBranding}>Manage letterhead and business profile</button>
      {!canManageAssets && <p className="designer-hint">Only a business owner or administrator can upload or remove business assets.</p>}
      {assetError && <p className="inline-error" role="alert">{assetError}</p>}
      {assetNotice && <p className="security-notice" role="status">{assetNotice}</p>}
    </div>
  ) : settingsModal === "Colours" ? (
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
  ) : settingsModal === "Background" ? (
    <div className="designer-background-controls">
      <p className="designer-hint">Choose a subtle page colour for the live preview and generated document.</p>
      <div className="designer-background-swatches">
        {[["#ffffff", "White"], ["#fcf8f2", "Warm"], ["#f3f7fa", "Cool"], ["#f2f7f2", "Soft green"]].map(([color, label]) => (
          <button key={color} type="button" className={designConfig.backgroundColor === color ? "designer-background-selected" : ""} aria-pressed={designConfig.backgroundColor === color} onClick={() => setDesignConfig((current) => ({ ...current, backgroundColor: color }))}>
            <span style={{ backgroundColor: color }} /><strong>{label}</strong>
          </button>
        ))}
      </div>
      <label className="designer-color-field"><span>Custom page colour</span><input type="color" value={designConfig.backgroundColor ?? "#ffffff"} onChange={(event) => setDesignConfig((current) => ({ ...current, backgroundColor: event.target.value }))} /></label>
    </div>
  ) : settingsModal === "Shapes" ? (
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
  ) : settingsModal === "Photos" ? (
    <div className="designer-photos-settings">
      <p className="designer-hint">Attach up to {maxPhotosPerInvoice} PNG or JPEG photos (2 MB each). They are added after the invoice details in its PDF. Duplicated invoices do not copy invoice-specific photos.</p>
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
    </div>
  ) : null;

  return (
    <div className={page ? "invoice-designer-page" : "invoice-create-workspace-shell"}>
      {stage === "edit" && <section className="invoice-create-workspace" aria-labelledby="invoice-create-title">
        <header className="invoice-create-header">
          <button type="button" className="designer-back" aria-label="Close invoice creation" onClick={onClose}><ArrowLeft size={17} /></button>
          <div><span>STAGE 1 · INVOICE DETAILS</span><h1 id="invoice-create-title">{isEditing ? "Edit draft invoice" : "Create invoice"}</h1></div>
          <div className="invoice-create-number"><span>INVOICE NUMBER</span><strong>{invoiceNumber}</strong></div>
        </header>
        <div className="invoice-create-scroll">
          <section className="invoice-create-card">
            <div className="invoice-create-card-heading"><div><span>INVOICE DETAILS</span><h2>Recipient and dates</h2></div><p>Customer details are optional.</p></div>
            <div className="invoice-create-fields">
              <label className="field"><span>Existing customer (optional)</span>
                <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                  <option value="">No customer selected</option>
                  {customers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.company ? ` · ${entry.company}` : ""}</option>)}
                </select>
              </label>
              <label className="field"><span>Invoice date</span><input type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} required /></label>
              <label className="field"><span>Due date</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} required /></label>
              <label className="field"><span>Currency</span><select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                {!["KES", "USD", "EUR", "GBP", "UGX", "TZS"].includes(currency) && <option value={currency}>{currency}</option>}
                {["KES", "USD", "EUR", "GBP", "UGX", "TZS"].map((item) => <option key={item} value={item}>{item}</option>)}
              </select></label>
            </div>
            {!customer && <div className="invoice-create-recipient">
              <p>Enter recipient details manually or leave them blank for a walk-in invoice.</p>
              <div className="invoice-create-fields">
                <label className="field"><span>Recipient name (optional)</span><input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></label>
                <label className="field"><span>Company (optional)</span><input value={recipientCompany} onChange={(event) => setRecipientCompany(event.target.value)} /></label>
                <label className="field"><span>Email (optional)</span><input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} /></label>
                <label className="field"><span>Phone (optional)</span><input value={recipientPhone} onChange={(event) => setRecipientPhone(event.target.value)} /></label>
                <label className="field"><span>Billing address (optional)</span><input value={recipientAddress} onChange={(event) => setRecipientAddress(event.target.value)} /></label>
              </div>
              <label className="designer-save-customer"><input type="checkbox" checked={saveCustomerToList} onChange={(event) => setSaveCustomerToList(event.target.checked)} /><span>Save these details to Customer List</span></label>
            </div>}
            {customer && <div className="designer-customer-summary"><strong>{recipient.company || recipient.name}</strong><span>{[recipient.company ? recipient.name : "", recipient.email, recipient.phone, recipient.address].filter(Boolean).join(" · ")}</span></div>}
          </section>

          <section className="invoice-create-card invoice-create-items-card">
            <div className="invoice-create-card-heading"><div><span>ITEMS & SERVICES</span><h2>Invoice line items</h2></div><p>Click cells to edit. Use keyboard navigation and copy/paste.</p></div>
            <InvoiceItemsGrid
              items={items}
              currency={currency}
              defaultTaxRateBps={taxRateBps}
              onChange={(next) => { setItems(next); setError(""); }}
              onAddItem={() => { setNewItem(createBlankInvoiceItem()); setError(""); setAddItemOpen(true); }}
              onError={setError}
            />
            <div className="designer-invoice-totals" aria-label="Invoice totals">
              <div><span>Subtotal</span><strong>{formatMoney(subtotalCents, currency)}</strong></div>
              <div><span>Discount</span><strong>-{formatMoney(discountCents, currency)}</strong></div>
              <div><span>VAT</span><strong>{formatMoney(taxCents, currency)}</strong></div>
              <div className="designer-invoice-grand-total"><span>Grand total</span><strong>{formatMoney(totalCents, currency)}</strong></div>
            </div>
          </section>

          <section className="invoice-create-card invoice-create-notes-card">
            <div className="invoice-create-card-heading"><div><span>ADDITIONAL INFORMATION</span><h2>Notes and payment instructions</h2></div></div>
            <div className="invoice-create-fields invoice-create-textareas">
              <label className="field"><span>Notes & payment instructions</span><textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Add a note or instructions for your customer…" /></label>
              <label className="field"><span>Terms and conditions</span><textarea rows={4} value={terms} onChange={(event) => setTerms(event.target.value)} placeholder="Add payment terms or conditions…" /></label>
            </div>
          </section>
          {error && <p className="inline-error" role="alert">{error}</p>}
        </div>
        <footer className="invoice-create-footer">
          <span>Stage 1 of 2 · Invoice details and calculations</span>
          <div>
            <button type="button" className="designer-draft-button" disabled={hasInvalidDraftAmounts} onClick={() => save(true, true)}><Save size={15} /> Save Draft</button>
            <button type="button" className="designer-issue-button" onClick={previewInvoice}>Preview Invoice <Eye size={15} /></button>
          </div>
        </footer>
      </section>}

      {stage === "design" && <div className="invoice-designer-backdrop invoice-designer-stage-backdrop">
      <section
        className={`invoice-designer ${mobileView === "preview" ? "designer-mobile-preview" : ""} ${fullScreen ? "designer-fullscreen-preview" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Invoice designer"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            if (settingsModal) cancelSettingsModal();
            else if (addItemOpen) setAddItemOpen(false);
            else setStage("edit");
          }
        }}
      >
        <header className="designer-header">
          <button type="button" className="designer-back" aria-label="Back to invoice editing" onClick={() => setStage("edit")}><ArrowLeft size={17} /></button>
          <div className="designer-heading"><strong>Invoice Designer</strong><span>STAGE 2 · DESIGN AND PREVIEW</span></div>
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
                <button key={name} type="button" className={section === name ? "designer-tool-active" : ""} aria-pressed={section === name} onClick={() => chooseDesignerSection(name)}>
                  <Icon size={17} /><span>{name}</span>
                </button>
              ))}
            </nav>
          </aside>

          <main className="designer-editor">
            <div className="designer-section-heading">
              <div><span>DESIGN TOOLS</span><h2>Customize your invoice</h2></div>
              <span className="designer-draft-indicator">{items.length} item{items.length === 1 ? "" : "s"} · {isEditing ? "Draft saved" : "Unsaved draft"}</span>
            </div>
            <section className="designer-stage-summary">
              <span>LIVE DESIGN WORKSPACE</span>
              <h3>{selectedTemplate?.name ?? "Business default"} template</h3>
              <p>Choose a design submenu to customize the invoice. Your document preview updates as soon as you apply changes.</p>
              <div className="designer-stage-summary-stats">
                <div><span>Items</span><strong>{items.length}</strong></div>
                <div><span>Invoice total</span><strong>{formatMoney(totalCents, currency)}</strong></div>
                <div><span>Currency</span><strong>{currency}</strong></div>
              </div>
              <button type="button" className="designer-settings-link" onClick={() => setStage("edit")}>Back to invoice details</button>
            </section>
            {error && <p className="inline-error" role="alert">{error}</p>}
          </main>

          <aside className="designer-preview-panel" aria-label="Live invoice preview">
            <div className="designer-preview-toolbar">
              <div><span>LIVE PREVIEW</span><strong>{(designConfig.pageSize ?? "a4").toUpperCase()} {designConfig.orientation ?? "portrait"} · {selectedTemplate?.name ?? "Business default"}</strong></div>
              <div className="designer-zoom-actions">
                <button type="button" className="designer-icon-button" aria-label="Zoom out" disabled={zoom <= 0.6} onClick={() => setZoom((current) => Math.max(0.6, Number((current - 0.1).toFixed(2))))}><ZoomOut size={15} /></button>
                <span>{Math.round(zoom * 100)}%</span>
                <button type="button" className="designer-icon-button" aria-label="Zoom in" disabled={zoom >= 1.4} onClick={() => setZoom((current) => Math.min(1.4, Number((current + 0.1).toFixed(2))))}><ZoomIn size={15} /></button>
              </div>
            </div>
            <div className="designer-preview-scroll">
              <div className="designer-paper-frame" style={{ width: `${paperWidth * zoom}px`, height: `${paperHeight * zoom}px` }}>
                <article className={`designer-paper invoice-preview-${designConfig.layout ?? settings.invoiceLayout ?? "classic"} invoice-paper-spacing-${designConfig.spacing ?? "comfortable"} invoice-paper-table-${designConfig.tableLayout ?? "standard"} invoice-paper-position-${designConfig.position ?? "left"}`} style={{
                  width: `${paperWidth}px`,
                  minHeight: `${paperHeight}px`,
                  padding: `${paperMargin}px`,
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
                    <thead><tr>{["Description", "Qty", "Unit", "Unit price", "Discount", "VAT", "Total"].map((heading) => <th key={heading} style={{ backgroundColor: designConfig.tableHeaderColor ?? "#172033" }}>{heading}</th>)}</tr></thead>
                    <tbody>{items.map((item) => {
                      const gross = itemSubtotalCents(item);
                      const discount = item.discountCents ?? 0;
                      const taxable = Math.max(0, gross - discount);
                      const vatRate = item.taxRateBps ?? taxRateBps;
                      const vat = Math.round(taxable * vatRate / 10000);
                      return <tr key={item.id}>
                        <td>{item.description || "Invoice item"}</td>
                        <td>{item.quantity}</td>
                        <td>{item.unit ?? "unit"}</td>
                        <td>{formatMoney(item.unitPriceCents, currency)}</td>
                        <td>{discount > 0 ? `-${formatMoney(discount, currency)}` : "—"}</td>
                        <td>{vatRate / 100}%</td>
                        <td>{formatMoney(taxable + vat, currency)}</td>
                      </tr>;
                    })}</tbody>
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
                  {terms && <div className="designer-paper-notes"><strong>Terms and conditions</strong><p>{terms}</p></div>}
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

        {settingsModal && <DesignerPopup
          title={settingsModal}
          subtitle={settingsModal === "Photos" ? "Manage photos attached to this invoice." : "Customize this invoice and preview changes live."}
          onClose={cancelSettingsModal}
          actions={<>
            <button type="button" className="designer-cancel-button" onClick={cancelSettingsModal}>Cancel</button>
            <button type="button" className="designer-issue-button" onClick={applySettingsModal}>Apply changes</button>
          </>}
        >
          {settingsModalContent}
        </DesignerPopup>}

        {addItemOpen && <DesignerPopup
          title="Add invoice item"
          subtitle="Add a product or service, or enter a custom line item."
          onClose={() => setAddItemOpen(false)}
          actions={<>
            <button type="button" className="designer-cancel-button" onClick={() => setAddItemOpen(false)}>Cancel</button>
            <button type="button" className="designer-issue-button" onClick={addItemFromPopup}>Add item</button>
          </>}
        >
          <div className="designer-add-item-form">
            {products.length > 0 && <label className="field"><span>Choose from products & services</span><select value={newItem.productId ?? ""} onChange={(event) => selectProduct(event.target.value)}>
              <option value="">Custom item</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatMoney(product.priceCents, currency)}</option>)}
            </select></label>}
            <label className="field"><span>Item description</span><input autoFocus value={newItem.description} onChange={(event) => setNewItem((item) => ({ ...item, productId: null, description: event.target.value }))} placeholder="What are you billing for?" /></label>
            <div className="designer-add-item-fields">
              <label className="field"><span>Quantity</span><input type="number" min="0.001" step="0.001" value={newItem.quantity} onChange={(event) => setNewItem((item) => ({ ...item, quantity: Number(event.target.value) }))} /></label>
              <label className="field"><span>Unit</span><input value={newItem.unit ?? "unit"} onChange={(event) => setNewItem((item) => ({ ...item, unit: event.target.value }))} placeholder="unit" /></label>
              <label className="field"><span>Unit price ({currency})</span><input type="number" min="0" step="0.01" value={(newItem.unitPriceCents / 100).toFixed(2)} onChange={(event) => setNewItem((item) => ({ ...item, unitPriceCents: Math.round(Number(event.target.value) * 100) }))} /></label>
              <label className="field"><span>Discount ({currency})</span><input type="number" min="0" step="0.01" value={((newItem.discountCents ?? 0) / 100).toFixed(2)} onChange={(event) => setNewItem((item) => ({ ...item, discountCents: Math.round(Number(event.target.value) * 100) }))} /></label>
              <label className="field"><span>VAT (%)</span><input type="number" min="0" max="100" step="0.01" value={((newItem.taxRateBps ?? taxRateBps) / 100).toFixed(2)} onChange={(event) => setNewItem((item) => ({ ...item, taxRateBps: event.target.value === "" ? undefined : Math.round(Number(event.target.value) * 100) }))} /></label>
            </div>
            {error && <p className="inline-error" role="alert">{error}</p>}
          </div>
        </DesignerPopup>}

        <footer className="designer-footer designer-stage-footer">
          <span className="designer-save-hint">{serverMode && !isEditing ? "Save Design before downloading a PDF." : "Design changes are saved with the draft."}</span>
          <div>
            <button type="button" className="designer-draft-button" disabled={hasInvalidDraftAmounts} onClick={() => { save(true, true); setStage("edit"); }}><Save size={14} /> Save Draft</button>
            <button type="button" className="designer-save-design-button" disabled={hasInvalidDraftAmounts} onClick={() => save(true, true)}><Save size={14} /> Save Design</button>
            <button type="button" className="designer-download-button" disabled={serverMode && !isEditing} onClick={downloadCurrentInvoice}><Download size={14} /> Download PDF</button>
            <button type="button" className="designer-download-button" onClick={() => window.print()}><Printer size={14} /> Print</button>
            <button type="button" className="designer-issue-button" disabled={hasInvalidItem || totalCents <= 0} onClick={() => save(false)}>{isEditing ? "Generate Invoice" : "Generate Invoice"} <FileText size={15} /></button>
          </div>
        </footer>
      </section>
      </div>}
    </div>
  );
}
