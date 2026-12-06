-- Dismissing one report always un-hid its post/comment (0093), whatever the
-- other reports on it said: content the admin had removed via another
-- report ("actioned") came back, and content auto-hidden by 3+ advocates
-- came back while their reports were still open. Now a dismissal restores
-- the content only when no other report on it was actioned and fewer than
-- 3 other advocates still have open reports. "Actioned" is unchanged.
-- Report status only changes through admin_set_report_status (admin-only);
-- a trigger function can't be called directly.
create or replace function public.trg_report_dismissed_unhide()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  keep_hidden boolean;
begin
  if new.status is distinct from old.status and new.status in ('dismissed', 'actioned') then
    if new.status = 'actioned' then
      keep_hidden := true;
    else
      select
        exists (
          select 1 from public.reports r
          where r.target_type = new.target_type and r.target_id = new.target_id and r.id <> new.id and r.status = 'actioned'
        )
        or (
          select count(distinct r.reporter_id) from public.reports r
          where r.target_type = new.target_type and r.target_id = new.target_id and r.id <> new.id and r.status = 'open'
        ) >= 3
      into keep_hidden;
    end if;

    if new.target_type = 'post' then
      update public.posts set hidden_at = case when keep_hidden then coalesce(hidden_at, now()) end where id = new.target_id;
    elsif new.target_type = 'comment' then
      update public.comments set hidden_at = case when keep_hidden then coalesce(hidden_at, now()) end where id = new.target_id;
    end if;
  end if;
  return new;
end;
$$;
