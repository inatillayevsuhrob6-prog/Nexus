#!/usr/bin/env bash
set -euo pipefail

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"

DB_NAME="${POSTGRES_DB:-nexus_ai_manager}"
DB_USER="${POSTGRES_USER:-nexus_user}"

OUT_FILE="${BACKUP_DIR}/nexus_backup_${TIMESTAMP}.sql.gz"

echo "Creating PostgreSQL backup -> ${OUT_FILE}"
docker compose exec -T postgres pg_dump -U "$DB_USER" -d "$DB_NAME" | gzip > "$OUT_FILE"
echo "Backup completed: ${OUT_FILE}"
