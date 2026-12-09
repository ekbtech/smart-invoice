ALTER TABLE invoice_items
  ADD COLUMN unit_of_measure VARCHAR(40) NOT NULL DEFAULT 'unit' AFTER description;

UPDATE invoice_items invoice_item
JOIN products product
  ON product.tenant_id = invoice_item.tenant_id
  AND product.id = invoice_item.product_id
SET invoice_item.unit_of_measure = product.unit_of_measure;
