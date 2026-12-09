import { useState } from "react";
import type { Customer, Product } from "../types";
import { makeId } from "../utils";
import Modal from "./Modal";

type CustomerProps = { kind: "customer"; page?: boolean; initialCustomer?: Customer; onClose: () => void; onSave: (customer: Customer) => void };
type ProductProps = { kind: "product" | "service"; page?: boolean; initialProduct?: Product; onClose: () => void; onSave: (product: Product) => void };

export default function RecordDialog(props: CustomerProps | ProductProps) {
  const isCustomer = props.kind === "customer";
  const isService = props.kind === "service";
  const initialCustomer = props.kind === "customer" ? props.initialCustomer : undefined;
  const initialProduct = props.kind === "customer" ? undefined : props.initialProduct;
  const [name, setName] = useState(initialCustomer?.name ?? initialProduct?.name ?? "");
  const [email, setEmail] = useState(initialCustomer?.email ?? "");
  const [phone, setPhone] = useState(initialCustomer?.phone ?? "");
  const [company, setCompany] = useState(initialCustomer?.company ?? "");
  const [address, setAddress] = useState(initialCustomer?.address ?? "");
  const [description, setDescription] = useState(initialProduct?.description ?? "");
  const [category, setCategory] = useState(initialProduct?.category ?? (isService ? "Services" : "General"));
  const [code, setCode] = useState(initialProduct?.code ?? "");
  const [unitOfMeasure, setUnitOfMeasure] = useState(initialProduct?.unitOfMeasure ?? "unit");
  const [taxRate, setTaxRate] = useState(initialProduct?.taxRateBps == null ? "" : (initialProduct.taxRateBps / 100).toFixed(2));
  const [price, setPrice] = useState(initialProduct ? (initialProduct.priceCents / 100).toFixed(2) : "");

  const title = isCustomer ? initialCustomer ? "Edit customer" : "Add a customer" : initialProduct ? `Edit ${isService ? "service" : "product"}` : isService ? "Add a service" : "Add a product";

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCustomer) {
      props.onSave({
        id: initialCustomer?.id ?? makeId("customer"), name: name.trim(), email: email.trim(), phone: phone.trim(), company: company.trim(),
        address: address.trim(), initials: name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join(""),
        color: ["violet", "green", "pink", "blue"][Math.floor(Math.random() * 4)],
      });
    } else {
      props.onSave({
        id: initialProduct?.id ?? makeId("product"),
        name: name.trim(),
        description: description.trim(),
        category: isService ? "Services" : category.trim(),
        priceCents: Math.round(Number(price) * 100),
        kind: isService ? "service" : "product",
        code: code.trim(),
        unitOfMeasure: unitOfMeasure.trim() || "unit",
        taxRateBps: taxRate === "" ? null : Math.round(Number(taxRate) * 100),
      });
    }
  }

  function reset() {
    setName(initialCustomer?.name ?? initialProduct?.name ?? "");
    setEmail(initialCustomer?.email ?? "");
    setPhone(initialCustomer?.phone ?? "");
    setCompany(initialCustomer?.company ?? "");
    setAddress(initialCustomer?.address ?? "");
    setDescription(initialProduct?.description ?? "");
    setCategory(initialProduct?.category ?? (isService ? "Services" : "General"));
    setCode(initialProduct?.code ?? "");
    setUnitOfMeasure(initialProduct?.unitOfMeasure ?? "unit");
    setTaxRate(initialProduct?.taxRateBps == null ? "" : (initialProduct.taxRateBps / 100).toFixed(2));
    setPrice(initialProduct ? (initialProduct.priceCents / 100).toFixed(2) : "");
  }

  const form = (
    <form className={`form-stack ${props.page ? "record-page-form" : ""}`} onSubmit={save} onReset={(event) => { event.preventDefault(); reset(); }}>
      <label className="field"><span>{isCustomer ? "Full name" : isService ? "Service name" : "Product name"}</span><input autoFocus required value={name} onChange={(event) => setName(event.target.value)} placeholder={isCustomer ? "e.g. Mary Wanjiku" : isService ? "e.g. Design consultation" : "e.g. Office chair"} /></label>
      {isCustomer ? <>
        <label className="field"><span>Company</span><input value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company name" /></label>
        <label className="field"><span>Email address</span><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" /></label>
        <label className="field"><span>Phone number</span><input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+254 ..." /></label>
        <label className="field"><span>Billing address</span><input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="City, country" /></label>
      </> : <>
        <label className="field"><span>Description</span><input value={description} onChange={(event) => setDescription(event.target.value)} placeholder={isService ? "Describe the service" : "A short product description"} /></label>
        <div className="form-grid">
          <label className="field"><span>{isService ? "Service code" : "SKU (optional)"}</span><input value={code} onChange={(event) => setCode(event.target.value)} placeholder={isService ? "e.g. CONSULT-01" : "e.g. CHAIR-001"} /></label>
          {!isService && <label className="field"><span>Category</span><input list="product-categories" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="e.g. Furniture" /><datalist id="product-categories"><option value="General" /><option value="Design" /><option value="Development" /><option value="Consulting" /><option value="Other" /></datalist></label>}
          {!isService && <label className="field"><span>Unit of measure</span><input list="product-units" value={unitOfMeasure} onChange={(event) => setUnitOfMeasure(event.target.value)} placeholder="unit" /><datalist id="product-units"><option value="unit" /><option value="hour" /><option value="day" /><option value="kg" /><option value="m" /><option value="box" /></datalist></label>}
          <label className="field"><span>{isService ? "Price" : "Selling price"}</span><input type="number" min="0" step="0.01" required value={price} onChange={(event) => setPrice(event.target.value)} placeholder="0.00" /></label>
          <label className="field"><span>Tax rate (%)</span><input type="number" min="0" max="100" step="0.01" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} placeholder="Use business default" /></label>
        </div>
      </>}
      <div className="modal-actions">
        <button type="button" className="button button-quiet" onClick={props.onClose}>Cancel</button>
        {props.page && <button type="reset" className="button button-secondary">Reset</button>}
        <button type="submit" className="button button-primary">{initialCustomer || initialProduct ? "Save changes" : isCustomer ? "Add customer" : isService ? "Add service" : "Add product"}</button>
      </div>
    </form>
  );

  if (props.page) {
    return (
      <section className="record-page">
        <header className="record-page-heading">
          <div><span className="eyebrow">{isCustomer ? "CUSTOMER DIRECTORY" : isService ? "SERVICE CATALOG" : "PRODUCT CATALOG"}</span><h1>{title}</h1><p>{isCustomer ? initialCustomer ? "Update this customer's contact and billing details." : "Add a customer and keep their billing details in one place." : isService ? "Define a service that can be selected on invoices." : "Create a product that can be selected on invoices."}</p></div>
          <button type="button" className="button button-quiet" onClick={props.onClose}>Cancel</button>
        </header>
        <div className="panel record-page-panel">{form}</div>
      </section>
    );
  }

  return (
    <Modal title={title} subtitle={isCustomer ? initialCustomer ? "Update customer details." : "Keep billing details in one place." : initialProduct ? "Update this catalog item." : isService ? "Save a frequently used service for faster invoicing." : "Save a frequently used product for faster invoicing."} onClose={props.onClose}>
      {form}
    </Modal>
  );
}
