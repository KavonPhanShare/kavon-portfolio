#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DB_FILE="${SCRIPT_DIR}/projects.db"
BACKUP_DIR="${SCRIPT_DIR}/backups"

mkdir -p "${BACKUP_DIR}"

usage() {
    echo "Usage: $0 {backup|restore <filename>|list}"
    echo "  backup              Create a new online SQLite database snapshot"
    echo "  restore <filename>  Restore database from backups/<filename>"
    echo "  list                List all available database backup snapshots"
    exit 1
}

case "$1" in
    backup)
        TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
        TARGET_FILE="${BACKUP_DIR}/projects_backup_${TIMESTAMP}.db"
        echo "[BACKUP] Creating online SQLite backup to ${TARGET_FILE}..."
        python3 -c "
import sqlite3
source = sqlite3.connect('${DB_FILE}')
dest = sqlite3.connect('${TARGET_FILE}')
with dest:
    source.backup(dest)
source.close()
dest.close()
"
        echo "[SUCCESS] Backup created successfully: $(basename "${TARGET_FILE}") ($(du -h "${TARGET_FILE}" | cut -f1))"
        ;;

    restore)
        if [ -z "$2" ]; then
            echo "[ERROR] Please specify the backup filename to restore."
            echo "Available backups:"
            ls -lh "${BACKUP_DIR}"/*.db 2>/dev/null || echo "No backups found."
            exit 1
        fi

        BACKUP_FILE="${BACKUP_DIR}/$2"
        if [ ! -f "${BACKUP_FILE}" ]; then
            # Check if user passed path or relative filename
            if [ -f "$2" ]; then
                BACKUP_FILE="$2"
            else
                echo "[ERROR] Backup file not found: ${BACKUP_FILE}"
                exit 1
            fi
        fi

        echo "[RESTORE] Restoring database from ${BACKUP_FILE}..."
        python3 -c "
import sqlite3
source = sqlite3.connect('${BACKUP_FILE}')
dest = sqlite3.connect('${DB_FILE}')
with dest:
    source.backup(dest)
source.close()
dest.close()
"
        echo "[SUCCESS] Database restored successfully from $(basename "${BACKUP_FILE}")!"
        ;;

    list)
        echo "=== Available Database Backups in ${BACKUP_DIR} ==="
        if ls "${BACKUP_DIR}"/*.db 1>/dev/null 2>&1; then
            ls -lh "${BACKUP_DIR}"/*.db | awk '{print $9, "(" $5 ")"}'
        else
            echo "No backups created yet."
        fi
        ;;

    *)
        usage
        ;;
esac
