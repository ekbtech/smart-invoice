import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import type { ClipboardEvent, KeyboardEvent } from "react";
import type { InvoiceItem } from "../types";
import { formatMoney, makeId } from "../utils";

type Props = {
  items: InvoiceItem[];
  currency: string;
  defaultTaxRateBps: number;
  onChange: (items: InvoiceItem[]) => void;
  onAddItem: () => void;
  onError: (message: string) => void;
};

type GridSelection = { anchorRow: number; anchorCol: number; focusRow: number; focusCol: number };
type CellField = "description" | "quantity" | "unit" | "unitPriceCents" | "discountCents" | "taxRateBps";

const columnFields: CellField[] = ["description", "quantity", "unit", "unitPriceCents", "discountCents", "taxRateBps"];
const maxInvoiceItems = 100;

export function createBlankInvoiceItem(): InvoiceItem {
  return { id: makeId("item"), description: "", quantity: 1, unit: "unit", unitPriceCents: 0 };
}

function draftKey(row: number, column: number) {
  return `${row}:${column}`;
}

function lineSubtotal(item: InvoiceItem) {
  return Math.round(Math.round(item.quantity * 1000) * item.unitPriceCents / 1000);
}

function cellValue(item: InvoiceItem, column: number, defaultTaxRateBps: number) {
  switch (column) {
    case 0: return item.description;
    case 1: return String(item.quantity);
    case 2: return item.unit ?? "unit";
    case 3: return (item.unitPriceCents / 100).toFixed(2);
    case 4: return ((item.discountCents ?? 0) / 100).toFixed(2);
    case 5: return ((item.taxRateBps ?? defaultTaxRateBps) / 100).toFixed(2);
    default: return "";
  }
}

export default function InvoiceItemsGrid({ items, currency, defaultTaxRateBps, onChange, onAddItem, onError }: Props) {
  const tableRef = useRef<HTMLTableElement>(null);
  const movingFocus = useRef(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<GridSelection>({ anchorRow: 0, anchorCol: 0, focusRow: 0, focusCol: 0 });

  function setCell(row: number, column: number, value: string) {
    const item = items[row];
    if (!item) return;
    const field = columnFields[column];
    if (field === "description" || field === "unit") {
      onChange(items.map((entry, index) => index === row
        ? { ...entry, [field]: value, ...(field === "description" ? { productId: null } : {}) }
        : entry));
      return;
    }

    setDrafts((current) => ({ ...current, [draftKey(row, column)]: value }));
    if (value.trim() === "") {
      const emptyValue = field === "quantity" ? 0
        : field === "taxRateBps" ? undefined
          : 0;
      onChange(items.map((entry, index) => index === row ? { ...entry, [field]: emptyValue } : entry));
      return;
    }
    const parsed = Number(value.replaceAll(",", ""));
    if (!Number.isFinite(parsed)) return;
    const parsedValue = field === "quantity" ? parsed
      : field === "unitPriceCents" || field === "discountCents" ? Math.round(parsed * 100)
        : Math.round(parsed * 100);
    onChange(items.map((entry, index) => index === row ? { ...entry, [field]: parsedValue } : entry));
  }

  function focusCell(row: number, column: number, extend: boolean) {
    const targetRow = Math.max(0, Math.min(row, maxInvoiceItems - 1));
    const targetColumn = Math.max(0, Math.min(column, columnFields.length - 1));
    const rowCount = Math.max(items.length, targetRow + 1);
    if (rowCount > items.length) {
      onChange([...items, ...Array.from({ length: rowCount - items.length }, createBlankInvoiceItem)]);
    }
    movingFocus.current = true;
    setSelection((current) => ({
      anchorRow: extend ? current.anchorRow : targetRow,
      anchorCol: extend ? current.anchorCol : targetColumn,
      focusRow: targetRow,
      focusCol: targetColumn,
    }));
    requestAnimationFrame(() => {
      tableRef.current?.querySelector<HTMLInputElement>(`[data-grid-row="${targetRow}"][data-grid-col="${targetColumn}"]`)?.focus();
      movingFocus.current = false;
    });
  }

  function moveCell(row: number, column: number, rowDelta: number, columnDelta: number, extend: boolean) {
    let nextRow = row + rowDelta;
    let nextColumn = column + columnDelta;
    if (nextColumn < 0) {
      nextRow -= 1;
      nextColumn = columnFields.length - 1;
    } else if (nextColumn >= columnFields.length) {
      nextRow += 1;
      nextColumn = 0;
    }
    focusCell(Math.max(0, nextRow), nextColumn, extend);
  }

  function handleCellKeyDown(event: KeyboardEvent<HTMLInputElement>, row: number, column: number) {
    if (event.key === "ArrowUp" || event.key === "ArrowDown" || event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      const delta = event.key === "ArrowUp" || (event.key === "Enter" && event.shiftKey) || (event.key === "Tab" && event.shiftKey) ? -1 : 1;
      const extend = event.shiftKey && event.key.startsWith("Arrow");
      if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "Tab") {
        moveCell(row, column, 0, event.key === "ArrowLeft" || (event.key === "Tab" && event.shiftKey) ? -1 : 1, extend);
      } else {
        moveCell(row, column, delta, 0, extend);
      }
    }
  }

  function rangeBounds() {
    return {
      firstRow: Math.min(selection.anchorRow, selection.focusRow),
      lastRow: Math.min(items.length - 1, Math.max(selection.anchorRow, selection.focusRow)),
      firstCol: Math.min(selection.anchorCol, selection.focusCol),
      lastCol: Math.max(selection.anchorCol, selection.focusCol),
    };
  }

  function handleCopy(event: ClipboardEvent<HTMLTableElement>) {
    const { firstRow, lastRow, firstCol, lastCol } = rangeBounds();
    const text = items.slice(firstRow, lastRow + 1).map((item, index) =>
      Array.from({ length: lastCol - firstCol + 1 }, (_, columnIndex) =>
        drafts[draftKey(firstRow + index, firstCol + columnIndex)] ?? cellValue(item, firstCol + columnIndex, defaultTaxRateBps),
      ).join("\t"),
    ).join("\n");
    event.clipboardData.setData("text/plain", text);
    event.preventDefault();
  }

  function pastedValue(item: InvoiceItem, field: CellField, value: string): InvoiceItem {
    if (field === "description") return { ...item, description: value, productId: null };
    if (field === "unit") return { ...item, unit: value || "unit" };
    if (value.trim() === "") {
      if (field === "taxRateBps") return { ...item, taxRateBps: undefined };
      return { ...item, [field]: 0 };
    }
    const parsed = Number(value.replaceAll(",", ""));
    if (!Number.isFinite(parsed)) return item;
    if (field === "quantity") return { ...item, quantity: parsed };
    if (field === "unitPriceCents" || field === "discountCents" || field === "taxRateBps") {
      return { ...item, [field]: Math.round(parsed * 100) };
    }
    return item;
  }

  function handlePaste(event: ClipboardEvent<HTMLTableElement>) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const row = Number(target.dataset.gridRow);
    const column = Number(target.dataset.gridCol);
    if (!Number.isInteger(row) || !Number.isInteger(column)) return;
    const text = event.clipboardData.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    const rows = text.replace(/\r?\n$/, "").split(/\r?\n/).map((line) => line.split("\t"));
    const neededCount = row + rows.length;
    if (neededCount > maxInvoiceItems) {
      onError(`An invoice can have up to ${maxInvoiceItems} items. Only the first ${maxInvoiceItems - row} pasted rows fit.`);
    }
    const acceptedRows = rows.slice(0, maxInvoiceItems - row);
    const next = [...items];
    while (next.length < row + acceptedRows.length) next.push(createBlankInvoiceItem());
    acceptedRows.forEach((values, rowOffset) => {
      values.slice(0, columnFields.length - column).forEach((value, columnOffset) => {
        const rowIndex = row + rowOffset;
        const colIndex = column + columnOffset;
        next[rowIndex] = pastedValue(next[rowIndex], columnFields[colIndex], value);
      });
    });
    onChange(next);
    setDrafts({});
    const targetRow = row + acceptedRows.length - 1;
    const pastedColumnCount = acceptedRows.reduce((count, values) => Math.max(count, values.length), 1);
    const targetColumn = Math.min(column + pastedColumnCount - 1, columnFields.length - 1);
    setSelection({ anchorRow: targetRow, anchorCol: targetColumn, focusRow: targetRow, focusCol: targetColumn });
    requestAnimationFrame(() => {
      tableRef.current?.querySelector<HTMLInputElement>(`[data-grid-row="${targetRow}"][data-grid-col="${targetColumn}"]`)?.focus();
    });
  }

  function updateRow(transform: (current: InvoiceItem[]) => InvoiceItem[]) {
    const next = transform(items);
    onChange(next);
    setDrafts({});
    setSelection((current) => ({ ...current, focusRow: Math.min(current.focusRow, next.length - 1), anchorRow: Math.min(current.anchorRow, next.length - 1) }));
  }

  function addRow() {
    if (items.length >= maxInvoiceItems) {
      onError(`An invoice can have up to ${maxInvoiceItems} items.`);
      return;
    }
    onChange([...items, createBlankInvoiceItem()]);
    focusCell(items.length, 0, false);
  }

  function inSelection(row: number, column: number) {
    const { firstRow, lastRow, firstCol, lastCol } = rangeBounds();
    return row >= firstRow && row <= lastRow && column >= firstCol && column <= lastCol;
  }

  return (
    <div className="invoice-items-grid-wrap">
      <div className="invoice-items-grid-toolbar">
        <span>Click a cell to edit · use arrows, Enter or Tab to move · copy and paste TSV ranges</span>
        <button type="button" className="designer-add-item" onClick={onAddItem}><Plus size={14} /> Add Item</button>
      </div>
      <div className="invoice-items-grid-scroll">
        <table ref={tableRef} className="invoice-spreadsheet" role="grid" aria-label="Invoice items spreadsheet" onCopy={handleCopy} onPaste={handlePaste}>
          <thead>
            <tr>
              <th scope="col">Item Description</th>
              <th scope="col">Quantity</th>
              <th scope="col">Unit</th>
              <th scope="col">Unit Price</th>
              <th scope="col">Discount</th>
              <th scope="col">VAT</th>
              <th scope="col">Total</th>
              <th scope="col" aria-label="Row actions" />
            </tr>
          </thead>
          <tbody>
            {items.map((item, row) => {
              const grossCents = lineSubtotal(item);
              const discountCents = item.discountCents ?? 0;
              const taxableCents = Math.max(0, grossCents - discountCents);
              const rate = item.taxRateBps ?? defaultTaxRateBps;
              const lineTaxCents = Math.round(taxableCents * rate / 10000);
              const total = taxableCents + lineTaxCents;
              const cell = (column: number, field: CellField, label: string, type: "text" | "number" = "text") => (
                <td className={inSelection(row, column) ? "invoice-spreadsheet-cell-selected" : ""} key={field}>
                  <input
                    type={type}
                    inputMode={type === "number" ? "decimal" : undefined}
                    min={type === "number" ? "0" : undefined}
                    step={type === "number" ? "0.01" : undefined}
                    aria-label={`Row ${row + 1} ${label}`}
                    data-grid-row={row}
                    data-grid-col={column}
                    value={drafts[draftKey(row, column)] ?? cellValue(item, column, defaultTaxRateBps)}
                    onChange={(event) => setCell(row, column, event.target.value)}
                    onFocus={() => {
                      if (!movingFocus.current) setSelection({ anchorRow: row, anchorCol: column, focusRow: row, focusCol: column });
                    }}
                    onBlur={() => setDrafts((current) => {
                      const next = { ...current };
                      delete next[draftKey(row, column)];
                      return next;
                    })}
                    onKeyDown={(event) => handleCellKeyDown(event, row, column)}
                  />
                </td>
              );
              return (
                <tr key={item.id}>
                  {cell(0, "description", "description")}
                  {cell(1, "quantity", "quantity", "number")}
                  {cell(2, "unit", "unit")}
                  {cell(3, "unitPriceCents", "unit price", "number")}
                  {cell(4, "discountCents", "discount", "number")}
                  {cell(5, "taxRateBps", "VAT rate", "number")}
                  <td className="invoice-spreadsheet-total">{formatMoney(total, currency)}</td>
                  <td className="invoice-spreadsheet-actions">
                    <button type="button" aria-label={`Move row ${row + 1} up`} title="Move up" disabled={row === 0} onClick={() => updateRow((current) => {
                      const next = [...current];
                      [next[row - 1], next[row]] = [next[row], next[row - 1]];
                      return next;
                    })}><ArrowUp size={13} /></button>
                    <button type="button" aria-label={`Move row ${row + 1} down`} title="Move down" disabled={row === items.length - 1} onClick={() => updateRow((current) => {
                      const next = [...current];
                      [next[row], next[row + 1]] = [next[row + 1], next[row]];
                      return next;
                    })}><ArrowDown size={13} /></button>
                    <button type="button" aria-label={`Duplicate row ${row + 1}`} title="Duplicate" disabled={items.length >= maxInvoiceItems} onClick={() => updateRow((current) => {
                      const next = [...current];
                      next.splice(row + 1, 0, { ...current[row], id: makeId("item") });
                      return next;
                    })}><Copy size={13} /></button>
                    <button type="button" aria-label={`Delete row ${row + 1}`} title="Delete" disabled={items.length <= 1} onClick={() => updateRow((current) => current.filter((_, index) => index !== row))}><Trash2 size={13} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" className="designer-add-item" onClick={addRow} disabled={items.length >= maxInvoiceItems}><Plus size={14} /> Add row</button>
    </div>
  );
}
