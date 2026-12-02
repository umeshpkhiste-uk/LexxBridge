-- Repairs payment dates shifted by the UTC bug fixed in b5c46cd: the app saved
-- toISOString().slice(0,10), so each save in IST moved transaction_date back a
-- day when created 00:00–05:30 IST, and on every edit. Each row below matches
-- that pattern exactly (saved date = IST creation date minus the number of
-- shifting saves), so it is set back to its IST creation date.
-- Guarded on the current shifted value, so re-running changes nothing and a
-- date the user has since corrected by hand is left alone.
update public.transactions t
set transaction_date = fix.correct_date
from (values
  ('089912af', date '2026-09-25', date '2026-09-26'),
  ('c13e8874', date '2026-09-26', date '2026-09-28'),
  ('6782c5a2', date '2026-09-29', date '2026-10-01'),
  ('7a2973a5', date '2026-10-09', date '2026-10-10'),
  ('cff8f368', date '2026-10-10', date '2026-10-11'),
  ('178ca200', date '2026-11-14', date '2026-11-15')
) as fix(id_prefix, shifted_date, correct_date)
where t.id::text like fix.id_prefix || '%'
  and t.transaction_date = fix.shifted_date
returning left(t.id::text, 8) as id, t.transaction_date;
