-- Forward-only expansion for the record-based vault API.
-- Apply exactly once to the existing `selfcrypt` database after migration 001.
-- Do not run this file against a database where these columns already exist.

ALTER TABLE vault_folders
  ADD COLUMN encrypted_metadata MEDIUMBLOB NOT NULL AFTER folder_id;

ALTER TABLE vaults
  ADD COLUMN encrypted_preferences MEDIUMBLOB NULL AFTER ed25519_public_key;

ALTER TABLE vault_auth_challenges
  ADD COLUMN requested_method VARCHAR(8) NULL AFTER requested_operation,
  ADD COLUMN requested_path VARCHAR(128) NULL AFTER requested_method,
  ADD COLUMN request_digest BINARY(32) NULL AFTER requested_path;
