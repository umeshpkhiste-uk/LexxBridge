-- cases.next_hearing_at is only recomputed when a hearing row changes
-- (sync_case_next_hearing, 0006). Once that hearing's date passes, the case
-- keeps pointing at it, so a case with a later scheduled hearing showed
-- "Not scheduled" on Home and the case screen. Hourly, move every case whose
-- pointer has passed on to its next scheduled hearing (or null).

select cron.schedule(
  'refresh-case-next-hearing',
  '5 * * * *',
  $$
  update public.cases c
  set next_hearing_at = (
    select min(h.hearing_at)
    from public.hearings h
    where h.case_id = c.id and h.status = 'scheduled' and h.hearing_at >= now()
  )
  where c.next_hearing_at < now()
  $$
);
