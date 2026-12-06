import { t } from "@/shared/i18n/instance";
import { supabase } from "@/shared/lib/supabase";

// Personal to-dos (the "tasks" table) are deliberately NOT included here —
// the To-Do feature stays fully independent of this calendar, never synced.
export type AgendaItemType = "hearing" | "meeting";

export type AgendaItem = {
  id: string;
  type: AgendaItemType;
  title: string;
  subtitle: string | null;
  at: string;
  status: string;
  caseId: string | null;
  /** The case was archived or discontinued (handed over): no reminders. */
  caseArchived: boolean;
};

export async function listAgendaItems(params: { from: Date; to: Date }): Promise<AgendaItem[]> {
  const fromIso = params.from.toISOString();
  const toIso = params.to.toISOString();

  const [hearings, meetings] = await Promise.all([
    supabase
      .from("hearings")
      .select("id, case_id, hearing_at, hearing_type, status, cases(title, is_archived)")
      .gte("hearing_at", fromIso)
      .lte("hearing_at", toIso),
    supabase
      .from("meetings")
      .select("id, case_id, meeting_at, meeting_type, cases(title, is_archived), clients(full_name)")
      .gte("meeting_at", fromIso)
      .lte("meeting_at", toIso),
  ]);

  if (hearings.error) throw new Error(hearings.error.message);
  if (meetings.error) throw new Error(meetings.error.message);

  const items: AgendaItem[] = [
    ...(hearings.data as any[]).map((h) => ({
      id: h.id,
      type: "hearing" as const,
      title: h.hearing_type ?? t("common.hearing"),
      subtitle: h.cases?.title ?? null,
      at: h.hearing_at,
      status: h.status,
      caseId: h.case_id,
      caseArchived: !!h.cases?.is_archived,
    })),
    ...(meetings.data as any[]).map((m) => ({
      id: m.id,
      type: "meeting" as const,
      title: (m.meeting_type as string)?.replace(/_/g, " ") ?? t("calendar.meeting"),
      subtitle: m.cases?.title ?? m.clients?.full_name ?? null,
      at: m.meeting_at,
      status: "scheduled",
      caseId: m.case_id,
      caseArchived: !!m.cases?.is_archived,
    })),
  ];

  return items.sort((a, b) => a.at.localeCompare(b.at));
}
