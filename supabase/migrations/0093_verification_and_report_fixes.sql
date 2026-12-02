-- 0090 fix: when an advocate who is already verified resubmits and the new
-- request is approved, their OWN older verified request was marked
-- 'rejected' with "verified for another advocate" — wrong and confusing in
-- their history. Their own older request is now 'expired'; another
-- advocate's claim on the same number is still revoked as before.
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
      if dup.advocate_id = new.advocate_id then
        update public.verification_requests set status = 'expired', reviewed_at = now() where id = dup.id;
      else
        update public.verification_requests
        set status = 'rejected', review_notes = 'This Bar Council number was verified for another advocate.', reviewed_at = now()
        where id = dup.id;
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

-- 0090 fix: the Admin screen's only report action was "Dismiss", which
-- (via this trigger) un-hides the content — so acting on a genuinely abusive
-- post would have restored it. Admins now also get "Remove" (status
-- 'actioned'), which hides the post/comment even below the 3-report mark.
create or replace function public.trg_report_dismissed_unhide()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status and new.status in ('dismissed', 'actioned') then
    if new.target_type = 'post' then
      update public.posts set hidden_at = case when new.status = 'actioned' then coalesce(hidden_at, now()) end where id = new.target_id;
    elsif new.target_type = 'comment' then
      update public.comments set hidden_at = case when new.status = 'actioned' then coalesce(hidden_at, now()) end where id = new.target_id;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.trg_report_dismissed_unhide() from public, anon, authenticated;
