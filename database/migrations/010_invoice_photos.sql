CREATE TABLE invoice_photos (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  invoice_id CHAR(36) NOT NULL,
  file_name VARCHAR(180) NOT NULL,
  mime_type VARCHAR(32) NOT NULL,
  photo_data MEDIUMBLOB NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_invoice_photos_tenant_invoice (tenant_id, invoice_id, created_at),
  CONSTRAINT fk_invoice_photos_invoice
    FOREIGN KEY (tenant_id, invoice_id) REFERENCES invoices(tenant_id, id) ON DELETE CASCADE
) ENGINE=InnoDB;
