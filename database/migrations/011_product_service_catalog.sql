ALTER TABLE products
  ADD COLUMN item_type ENUM('product', 'service') NOT NULL DEFAULT 'product' AFTER tenant_id,
  ADD COLUMN item_code VARCHAR(80) NULL AFTER category,
  ADD COLUMN unit_of_measure VARCHAR(40) NOT NULL DEFAULT 'unit' AFTER item_code;

CREATE UNIQUE INDEX uq_products_tenant_code
  ON products (tenant_id, item_code);
