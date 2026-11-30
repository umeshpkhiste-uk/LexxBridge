#!/usr/bin/env bash
# Backs up the live database (roles, schema, data) into a dated folder
# outside the repo. Supabase's Free plan makes no automatic backups, so this
# is the only copy until the project moves to Pro (docs/DISASTER_RECOVERY.md).
#
# Run from the repo root:  bash scripts/backup-db.sh
# The Supabase CLI asks for the database password; it is never stored here.
# The dump holds every user's personal data: keep the folder encrypted
# (FileVault) and never commit it.
#
# Storage files (photos, documents) are not included.
set -euo pipefail

dir="${BACKUP_DIR:-$HOME/LexxBridge-backups}/$(date +%Y-%m-%d_%H%M)"
mkdir -p "$dir"
chmod 700 "$dir"

supabase db dump --linked --role-only -f "$dir/roles.sql"
supabase db dump --linked -f "$dir/schema.sql"
supabase db dump --linked --data-only --use-copy -f "$dir/data.sql"

echo "Backup written to $dir"
