ALTER TABLE users
  ADD COLUMN terms_accepted_at DATETIME(3) NULL,
  ADD COLUMN terms_version VARCHAR(40) NULL;

UPDATE users
SET email_verified_at = created_at
WHERE email_verified_at IS NULL;

CREATE TABLE email_verification_tokens (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash BINARY(32) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  consumed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_email_verification_tokens_hash (token_hash),
  KEY ix_email_verification_tokens_user (user_id, consumed_at),
  KEY ix_email_verification_tokens_expiry (expires_at),
  CONSTRAINT fk_email_verification_tokens_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;
