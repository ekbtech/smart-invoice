import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Customer, InvoiceItem, Product, Quotation } from "../types";
import { formatMoney, makeId } from "../utils";
import Modal from "./Modal";

type Props = {
  customers: Customer[];
  products: Product[];
  currency: string;
  taxRateBps: number;
  onClose: () => void;
  onSave: (quotation: Quotation) => Promise<void>;
};

function blankItem(): InvoiceItem {
  return { id: makeId("quote-item"), description: "", quantity: 1, unitPriceCents: 0 };
}

export default function QuotationDialog({ customers, products, currency, taxRateBps, onClose, onSave }: Props) {
  const [customerId, setCustomerId] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientCompany, setRecipientCompany] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [recipientAddress, setRecipientAddress] = useState("");
  const [saveCustomerToList, setSaveCustomerToList] = useState(false);
  const [expiryDate, setExpiryDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 30);
    return date.toISOString().slice(0, 10);
  });
  const [items, setItems] = useState<InvoiceItem[]>([blankItem()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
  const subtotalCents = useMemo(() => items.reduce((sum, item) => sum + Math.round(item.quantity * item.unitPriceCents), 0), [items]);
  const taxCents = Math.round(subtotalCents * taxRateBps / 10000);
  const hasInvalidItem = items.some((item) =>
    !item.description.trim()
    || !Number.isFinite(item.quantity)
    || item.quantity <= 0
    || !Number.isSafeInteger(item.unitPriceCents)
    || item.unitPriceCents < 0,
  );

  function updateItem(id: string, updates: Partial<InvoiceItem>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...updates } : item));
  }

  async function save() {
    if (saveCustomerToList && !customer && !recipientName.trim()) {
      setError("Enter a recipient name before saving these details to the Customer List.");
      return;
    }
    if (!customer && recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      setError("Enter a valid recipient email address.");
      return;
    }
    if (hasInvalidItem || subtotalCents + taxCents <= 0) return;
    setBusy(true);
    setError("");
    try {
      await onSave({
        id: makeId("quotation"),
        number: "",
        customerId: customer?.id ?? null,
        customerName: recipient.name,
        customerEmail: recipient.email,
        customerCompany: recipient.company,
        customerPhone: recipient.phone,
        customerAddress: recipient.address,
        saveCustomerToList: saveCustomerToList && !customer,
        currency,
        issueDate: new Date().toISOString().slice(0, 10),
        expiryDate,
        status: "draft",
        subtotalCents,
        discountCents: 0,
        taxCents,
        totalCents: subtotalCents + taxCents,
        items,
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this quotation.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Create quotation" subtitle="Prepare an estimate before issuing an invoice." onClose={onClose} wide>
      <div className="form-grid invoice-meta">
        <label className="field"><span>Select existing customer (optional)</span><select autoFocus value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">No customer selected</option>{customers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.company}</option>)}</select></label>
        <label className="field"><span>Expiry date</span><input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} /></label>
      </div>
      {!customer && <div className="quotation-recipient-fields">
        <p>Enter recipient details manually, or leave them blank for a walk-in quotation.</p>
        <div className="form-grid invoice-meta">
          <label className="field"><span>Recipient name (optional)</span><input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></label>
          <label className="field"><span>Company (optional)</span><input value={recipientCompany} onChange={(event) => setRecipientCompany(event.target.value)} /></label>
          <label className="field"><span>Email (optional)</span><input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} /></label>
          <label className="field"><span>Phone (optional)</span><input value={recipientPhone} onChange={(event) => setRecipientPhone(event.target.value)} /></label>
          <label className="field"><span>Billing address (optional)</span><input value={recipientAddress} onChange={(event) => setRecipientAddress(event.target.value)} /></label>
        </div>
        <label className="designer-save-customer"><input type="checkbox" checked={saveCustomerToList} onChange={(event) => setSaveCustomerToList(event.target.checked)} /><span>Save these details to Customer List</span></label>
      </div>}
      {customer && <p className="quote-selected-customer">Recipient: <strong>{recipient.company || recipient.name}</strong>{recipient.email && ` · ${recipient.email}`}</p>}
      <div className="line-items-heading"><div><h3>Estimate items</h3><span>{taxRateBps / 100}% VAT</span></div></div>
      <div className="invoice-item-list">
        {items.map((item) => <div className="invoice-item-row quote-item-row" key={item.id}>
          <label className="field item-description"><span>Description</span><input value={item.description} onChange={(event) => updateItem(item.id, { description: event.target.value })} placeholder="What are you quoting for?" /></label>
          <label className="field item-quantity"><span>Qty</span><input type="number" min="0.01" step="0.01" value={item.quantity} onChange={(event) => updateItem(item.id, { quantity: Number(event.target.value) })} /></label>
          <label className="field item-price"><span>Unit price ({currency})</span><input type="number" min="0" step="0.01" value={(item.unitPriceCents / 100).toFixed(2)} onChange={(event) => updateItem(item.id, { unitPriceCents: Math.round(Number(event.target.value) * 100) })} /></label>
          <label className="field item-total"><span>Amount</span><output>{formatMoney(Math.round(item.quantity * item.unitPriceCents), currency)}</output></label>
          <div className="item-actions"><select className="product-picker" aria-label="Choose from products" value="" onChange={(event) => {
            const product = products.find((entry) => entry.id === event.target.value);
            if (product) updateItem(item.id, { description: product.name, unitPriceCents: product.priceCents });
          }}><option value="">Catalog</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select><button className="icon-button danger-icon" aria-label="Remove item" onClick={() => setItems((current) => current.length > 1 ? current.filter((entry) => entry.id !== item.id) : current)}><Trash2 size={16} /></button></div>
        </div>)}
      </div>
      <button className="text-button add-line" onClick={() => setItems((current) => [...current, blankItem()])}><Plus size={16} /> Add line item</button>
      <div className="invoice-bottom"><p className="quote-validity">This quotation is valid until {new Intl.DateTimeFormat("en-KE", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${expiryDate}T00:00:00`))}.</p><div className="totals-box"><div><span>Subtotal</span><strong>{formatMoney(subtotalCents, currency)}</strong></div><div><span>VAT ({taxRateBps / 100}%)</span><strong>{formatMoney(taxCents, currency)}</strong></div><div className="grand-total"><span>Estimated total</span><strong>{formatMoney(subtotalCents + taxCents, currency)}</strong></div></div></div>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="modal-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || subtotalCents + taxCents <= 0 || hasInvalidItem} onClick={() => void save()}>{busy ? "Saving…" : "Save quotation"}</button></div>
    </Modal>
  );
}
