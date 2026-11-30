// One JSON line per event, so Supabase's function logs can be searched by
// field (event, notification_id, status...). Never pass message text,
// tokens, keys or other personal data in `fields`.
export function log(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown> = {}) {
  console[level](JSON.stringify({ level, event, ...fields }));
}
