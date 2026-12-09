ALTER TABLE tenants
  ADD COLUMN invoice_signature MEDIUMBLOB NULL,
  ADD COLUMN invoice_signature_mime_type VARCHAR(32) NULL,
  ADD COLUMN invoice_stamp MEDIUMBLOB NULL,
  ADD COLUMN invoice_stamp_mime_type VARCHAR(32) NULL;
