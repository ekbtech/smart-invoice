ALTER TABLE invoices
  DROP FOREIGN KEY fk_invoices_customer,
  MODIFY COLUMN customer_id CHAR(36) NULL,
  ADD COLUMN recipient_name VARCHAR(160) NULL AFTER customer_id,
  ADD COLUMN recipient_company VARCHAR(160) NULL AFTER recipient_name,
  ADD COLUMN recipient_email VARCHAR(254) NULL AFTER recipient_company,
  ADD COLUMN recipient_phone VARCHAR(40) NULL AFTER recipient_email,
  ADD COLUMN recipient_address VARCHAR(500) NULL AFTER recipient_phone,
  ADD CONSTRAINT fk_invoices_customer_optional FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id);

ALTER TABLE quotations
  DROP FOREIGN KEY fk_quotations_customer,
  MODIFY COLUMN customer_id CHAR(36) NULL,
  ADD COLUMN recipient_name VARCHAR(160) NULL AFTER customer_id,
  ADD COLUMN recipient_company VARCHAR(160) NULL AFTER recipient_name,
  ADD COLUMN recipient_email VARCHAR(254) NULL AFTER recipient_company,
  ADD COLUMN recipient_phone VARCHAR(40) NULL AFTER recipient_email,
  ADD COLUMN recipient_address VARCHAR(500) NULL AFTER recipient_phone,
  ADD CONSTRAINT fk_quotations_customer_optional FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id);

ALTER TABLE payments
  DROP FOREIGN KEY fk_payments_customer,
  MODIFY COLUMN customer_id CHAR(36) NULL,
  ADD CONSTRAINT fk_payments_customer_optional FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id);
