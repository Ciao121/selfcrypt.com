-- Initial Selfcrypt service schema. IDs and timestamps are supplied by the service.
-- Apply once to the already-created `selfcrypt` database as `selfcrypt_app`.
-- Provider credential values and user plaintext metadata never belong in these tables.

CREATE TABLE storage_providers (
  provider_id BINARY(16) NOT NULL,
  endpoint VARCHAR(2048) NOT NULL,
  region VARCHAR(255) NOT NULL,
  bucket VARCHAR(255) NOT NULL,
  status ENUM('available', 'unavailable') NOT NULL DEFAULT 'unavailable',
  credential_ref VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (provider_id),
  KEY ix_storage_providers_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE vaults (
  vault_id BINARY(16) NOT NULL,
  ed25519_public_key BINARY(32) NOT NULL,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (vault_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE vault_folders (
  vault_id BINARY(16) NOT NULL,
  folder_id BINARY(16) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (vault_id, folder_id),
  CONSTRAINT fk_vault_folders_vault FOREIGN KEY (vault_id)
    REFERENCES vaults (vault_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE vault_files (
  vault_id BINARY(16) NOT NULL,
  file_id BINARY(16) NOT NULL,
  encrypted_metadata MEDIUMBLOB NOT NULL,
  crypto_version VARCHAR(16) NOT NULL,
  status ENUM('uploading', 'completed', 'failed', 'deleted') NOT NULL DEFAULT 'uploading',
  map_provider_id BINARY(16) NULL,
  map_object_key VARCHAR(1024) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (vault_id, file_id),
  KEY ix_vault_files_status (vault_id, status),
  KEY ix_vault_files_map_provider (map_provider_id),
  CONSTRAINT chk_vault_files_map_reference_pair
    CHECK ((map_provider_id IS NULL) = (map_object_key IS NULL)),
  CONSTRAINT chk_vault_files_completed_map_reference
    CHECK (status <> 'completed' OR map_provider_id IS NOT NULL),
  CONSTRAINT chk_vault_files_deleted_timestamp
    CHECK ((status = 'deleted') = (deleted_at IS NOT NULL)),
  CONSTRAINT fk_vault_files_vault FOREIGN KEY (vault_id)
    REFERENCES vaults (vault_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_vault_files_map_provider FOREIGN KEY (map_provider_id)
    REFERENCES storage_providers (provider_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE vault_folder_files (
  entry_id BINARY(16) NOT NULL,
  vault_id BINARY(16) NOT NULL,
  parent_folder_id BINARY(16) NULL,
  file_id BINARY(16) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (entry_id),
  KEY ix_folder_files_parent (vault_id, parent_folder_id),
  KEY ix_folder_files_file (vault_id, file_id),
  CONSTRAINT fk_folder_files_parent FOREIGN KEY (vault_id, parent_folder_id)
    REFERENCES vault_folders (vault_id, folder_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_folder_files_file FOREIGN KEY (vault_id, file_id)
    REFERENCES vault_files (vault_id, file_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_folder_files_vault FOREIGN KEY (vault_id)
    REFERENCES vaults (vault_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE vault_folder_children (
  entry_id BINARY(16) NOT NULL,
  vault_id BINARY(16) NOT NULL,
  parent_folder_id BINARY(16) NULL,
  child_folder_id BINARY(16) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (entry_id),
  KEY ix_folder_children_parent (vault_id, parent_folder_id),
  KEY ix_folder_children_child (vault_id, child_folder_id),
  CONSTRAINT fk_folder_children_parent FOREIGN KEY (vault_id, parent_folder_id)
    REFERENCES vault_folders (vault_id, folder_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_folder_children_child FOREIGN KEY (vault_id, child_folder_id)
    REFERENCES vault_folders (vault_id, folder_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_folder_children_vault FOREIGN KEY (vault_id)
    REFERENCES vaults (vault_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE upload_sessions (
  upload_id BINARY(16) NOT NULL,
  vault_id BINARY(16) NOT NULL,
  file_id BINARY(16) NOT NULL,
  fragment_count_n TINYINT UNSIGNED NOT NULL,
  recovery_threshold_k TINYINT UNSIGNED NOT NULL,
  status ENUM('uploading', 'finalizing', 'completed', 'failed', 'cancelled') NOT NULL DEFAULT 'uploading',
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_acknowledged_at TIMESTAMP NULL DEFAULT NULL,
  completed_at TIMESTAMP NULL DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (upload_id),
  KEY ix_upload_sessions_vault_status (vault_id, status),
  KEY ix_upload_sessions_file (vault_id, file_id),
  CONSTRAINT chk_upload_sessions_fragment_bounds
    CHECK (fragment_count_n BETWEEN 3 AND 10 AND recovery_threshold_k BETWEEN 2 AND fragment_count_n - 1),
  CONSTRAINT fk_upload_sessions_file FOREIGN KEY (vault_id, file_id)
    REFERENCES vault_files (vault_id, file_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE temporary_fragment_placements (
  placement_id BINARY(16) NOT NULL,
  upload_id BINARY(16) NOT NULL,
  fragment_index TINYINT UNSIGNED NOT NULL,
  provider_id BINARY(16) NOT NULL,
  object_key VARCHAR(1024) NOT NULL,
  acknowledged_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (placement_id),
  KEY ix_temporary_placements_upload_fragment (upload_id, fragment_index),
  KEY ix_temporary_placements_provider_object (provider_id, object_key(191)),
  CONSTRAINT fk_temporary_placements_upload FOREIGN KEY (upload_id)
    REFERENCES upload_sessions (upload_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_temporary_placements_provider FOREIGN KEY (provider_id)
    REFERENCES storage_providers (provider_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE storage_cleanup_queue (
  cleanup_id BINARY(16) NOT NULL,
  provider_id BINARY(16) NOT NULL,
  object_key VARCHAR(1024) NOT NULL,
  status ENUM('pending', 'processing') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_attempt_at TIMESTAMP NULL DEFAULT NULL,
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (cleanup_id),
  KEY ix_cleanup_queue_work (status, created_at),
  KEY ix_cleanup_queue_provider_object (provider_id, object_key(191)),
  CONSTRAINT fk_cleanup_queue_provider FOREIGN KEY (provider_id)
    REFERENCES storage_providers (provider_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE vault_auth_challenges (
  challenge_id BINARY(16) NOT NULL,
  vault_id BINARY(16) NOT NULL,
  challenge_hash BINARY(32) NOT NULL,
  requested_operation VARCHAR(128) NOT NULL,
  status ENUM('pending', 'consumed', 'expired') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  consumed_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (challenge_id),
  UNIQUE KEY uq_auth_challenge_hash (challenge_hash),
  KEY ix_auth_challenges_vault_status_expiry (vault_id, status, expires_at),
  CONSTRAINT fk_auth_challenges_vault FOREIGN KEY (vault_id)
    REFERENCES vaults (vault_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
