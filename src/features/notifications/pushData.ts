type ReceivedNotification = { request: { content: { data?: Record<string, unknown> | null }; trigger?: unknown } };

/** The push's data. On Android it can come only in the raw Firebase message
 * (as fields, or as JSON in "body") with content.data empty, which let the
 * open-chat check miss and show a banner for the chat on screen. */
export function pushData(notification: ReceivedNotification): Record<string, unknown> {
  const data = notification.request.content.data;
  if (data && Object.keys(data).length) return data;
  const raw = (notification.request.trigger as { remoteMessage?: { data?: Record<string, string> } } | undefined)?.remoteMessage?.data;
  if (!raw) return {};
  try {
    const body = raw.body ? JSON.parse(raw.body) : null;
    if (body && typeof body === "object") return body as Record<string, unknown>;
  } catch {
    // "body" was the plain message text, not JSON
  }
  return raw;
}
