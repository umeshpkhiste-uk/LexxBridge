-- Take the admin off the daily-check path:
--   1. Email the admin (via send-account-notice, type admin_alert) when a
--      verification request or a report comes in, instead of polling.
--   2. Hide a post / comment from everyone but its author once 3 different
--      advocates report it; dismissing the report unhides it.
--   3. One Bar Council number (per state) can be verified for one advocate
--      only. A second claim is still accepted (a squatter must never lock
--      the real advocate out) and flagged in the alert; verifying one
--      revokes the other.

-- Shared: fire-and-forget admin email. Never blocks the triggering insert.
create or replace function public.send_admin_alert(p_subject text, p_text text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  internal_secret text;
begin
  select decrypted_secret into internal_secret from vault.decrypted_secrets where name = 'internal_function_secret';
  perform net.http_post(
    url := 'https://ujrosfflqevkytburevc.supabase.co/functions/v1/send-account-notice',
    body := jsonb_build_object('type', 'admin_alert', 'subject', p_subject, 'text', p_text),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret', internal_secret)
  );
exception when others then
  null; -- an email failure must never lose the request/report itself
end;
$$;

revoke execute on function public.send_admin_alert(text, text) from public, anon, authenticated;

-- 3. Bar number de-duplication ------------------------------------------------

-- "MAH/1234/2015", "mah 1234-2015" and "MAH12342015" are the same number.
alter table public.verification_requests
  add column bar_number_key text generated always as (
    upper(regexp_replace(bar_registration_number, '[^A-Za-z0-9]', '', 'g')) || '|' || upper(trim(bar_council_state))
  ) stored;

create unique index verification_requests_one_verified_per_bar_number
  on public.verification_requests (bar_number_key) where status = 'verified';

-- The client only ever submits through submit_verification_request(). This
-- direct-insert policy let a user write any status (e.g. 'verified') into
-- their own request row, which with the unique index above could block the
-- real advocate's approval.
drop policy if exists "advocate can submit verification requests" on public.verification_requests;

-- Verifying a request revokes any other advocate verified with the same
-- number: the admin has compared both documents and chosen this one.
create or replace function public.trg_verification_revoke_duplicates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  dup record;
begin
  if new.status = 'verified' and old.status is distinct from 'verified' then
    for dup in
      select id, advocate_id from public.verification_requests
      where bar_number_key = new.bar_number_key and status = 'verified' and id <> new.id
    loop
      update public.verification_requests
      set status = 'rejected', review_notes = 'This Bar Council number was verified for another advocate.', reviewed_at = now()
      where id = dup.id;
      if dup.advocate_id <> new.advocate_id then
        update public.advocate_profiles
        set verification_status = 'rejected',
            verification_notes = 'This Bar Council number was verified for another advocate. Contact grievance@lexxbridge.app if this is wrong.',
            verified_at = null
        where id = dup.advocate_id;
      end if;
    end loop;
  end if;
  return new;
end;
$$;

revoke execute on function public.trg_verification_revoke_duplicates() from public, anon, authenticated;

create trigger verification_requests_revoke_duplicates
  before update of status on public.verification_requests
  for each row execute function public.trg_verification_revoke_duplicates();

-- 1a. Alert on a new verification request, flagging number clashes.
create or replace function public.trg_alert_verification_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_verified_for text;
  v_other_pending int;
  v_text text;
begin
  select full_name into v_name from public.advocate_profiles where id = new.advocate_id;
  select p.full_name into v_verified_for
  from public.verification_requests r join public.advocate_profiles p on p.id = r.advocate_id
  where r.bar_number_key = new.bar_number_key and r.status = 'verified' and r.advocate_id <> new.advocate_id
  limit 1;
  select count(*) into v_other_pending from public.verification_requests
  where bar_number_key = new.bar_number_key and status = 'pending' and advocate_id <> new.advocate_id;

  v_text := format('%s submitted Bar Council number %s (%s) for verification.', coalesce(v_name, 'An advocate'), new.bar_registration_number, new.bar_council_state);
  if v_verified_for is not null then
    v_text := v_text || format(E'\n\nWARNING: this number is already verified for %s. Compare both documents and check the State Bar Council roll. Verifying this request removes the badge from %s.', v_verified_for, v_verified_for);
  end if;
  if v_other_pending > 0 then
    v_text := v_text || format(E'\n\nWARNING: %s other pending request(s) use the same number.', v_other_pending);
  end if;

  perform public.send_admin_alert(
    case when v_verified_for is not null or v_other_pending > 0 then 'DUPLICATE Bar number: verification request' else 'New verification request' end,
    v_text
  );
  return new;
end;
$$;

revoke execute on function public.trg_alert_verification_request() from public, anon, authenticated;

create trigger verification_requests_alert_admin
  after insert on public.verification_requests
  for each row execute function public.trg_alert_verification_request();

-- 2. Auto-hide reported posts / comments --------------------------------------

alter table public.posts add column hidden_at timestamptz;
alter table public.comments add column hidden_at timestamptz;

-- Authors can edit their own rows, so stop them un-hiding (or hiding)
-- through a direct update. Inside the SECURITY DEFINER triggers below
-- current_user is the owner, not 'authenticated' (same check as 0063).
create or replace function public.protect_hidden_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user = 'authenticated' and new.hidden_at is distinct from old.hidden_at then
    raise exception 'hidden_at is set by moderation only';
  end if;
  return new;
end;
$$;

create trigger posts_protect_hidden_at before update on public.posts
  for each row execute function public.protect_hidden_at();
create trigger comments_protect_hidden_at before update on public.comments
  for each row execute function public.protect_hidden_at();

-- Hidden rows stay visible to their author only. can_see_post() reads posts
-- under RLS, so comments on a hidden post disappear with it.
drop policy "advocate can read own and connections' posts" on public.posts;
create policy "advocate can read own and connections' posts" on public.posts for select
  using (public.can_see_posts_of(author_id) and (hidden_at is null or author_id = (select auth.uid())));

drop policy "advocate can read comments on visible posts" on public.comments;
create policy "advocate can read comments on visible posts" on public.comments for select
  using (public.can_see_post(post_id) and (hidden_at is null or author_id = (select auth.uid())));

create or replace function public.trg_report_autohide_and_alert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reporters int;
  v_hidden boolean := false;
begin
  select count(distinct reporter_id) into v_reporters from public.reports
  where target_type = new.target_type and target_id = new.target_id and status = 'open';

  if v_reporters >= 3 then
    if new.target_type = 'post' then
      update public.posts set hidden_at = now() where id = new.target_id and hidden_at is null;
      v_hidden := found;
    elsif new.target_type = 'comment' then
      update public.comments set hidden_at = now() where id = new.target_id and hidden_at is null;
      v_hidden := found;
    end if;
  end if;

  perform public.send_admin_alert(
    case when v_hidden then format('Reported %s auto-hidden', new.target_type) else format('New report: %s', new.target_type) end,
    format(E'A %s was reported.\nReason: %s\nAdvocates who reported it: %s', new.target_type, new.reason, v_reporters)
      || case when v_hidden then E'\n\nIt reached 3 reports and is now hidden from everyone except its author. Dismiss the report in the Admin screen to show it again.' else '' end
  );
  return new;
end;
$$;

revoke execute on function public.trg_report_autohide_and_alert() from public, anon, authenticated;

create trigger reports_autohide_and_alert
  after insert on public.reports
  for each row execute function public.trg_report_autohide_and_alert();

-- Dismissing a report = the admin found the content fine: show it again.
create or replace function public.trg_report_dismissed_unhide()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'dismissed' and old.status is distinct from 'dismissed' then
    if new.target_type = 'post' then
      update public.posts set hidden_at = null where id = new.target_id;
    elsif new.target_type = 'comment' then
      update public.comments set hidden_at = null where id = new.target_id;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.trg_report_dismissed_unhide() from public, anon, authenticated;

create trigger reports_dismissed_unhide
  after update of status on public.reports
  for each row execute function public.trg_report_dismissed_unhide();
