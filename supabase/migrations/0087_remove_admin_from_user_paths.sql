-- Take the admin account out of the paths ordinary users run through.
--
-- 1. The admin account has no advocate profile. Search, suggestions and
--    public profile pages read public_advocate_profiles, which until now
--    ran is_admin() on every row to hide the admin. With no profile row
--    there is nothing to hide, so that per-row check goes.
--    New admins: a trigger on `admins` removes the profile that
--    handle_new_user created at sign-up.
-- 2. verification_requests.admin_notes becomes review_notes, so the
--    advocate's own data carries no admin naming.
-- 3. The storage policy letting admins read the verification-documents
--    bucket is dropped. The admin screen now gets a 5-minute link from the
--    admin-verification-url Edge Function instead.
--
-- Contains SECURITY DEFINER functions, which apply_migration declines in this
-- environment (docs/RULES.md): run the whole file in the Supabase SQL editor.

-- 1. No profile for admins -------------------------------------------------

delete from public.advocate_profiles p
where exists (select 1 from public.admins a where a.user_id = p.id);

create or replace function public.remove_admin_profile()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  delete from public.advocate_profiles where id = new.user_id;
  return new;
end;
$$;

create trigger admins_remove_profile
  after insert on public.admins
  for each row execute function public.remove_admin_profile();

-- Same as 0061, minus `not public.is_admin(id)`.
create or replace view public.public_advocate_profiles
with (security_invoker = false) as
select
  id,
  full_name,
  headline,
  about,
  city,
  state,
  languages,
  practice_areas,
  courts,
  years_of_experience,
  website,
  profile_photo_url,
  verification_status = 'verified'::verification_status as is_verified,
  case when contact_info_visible then contact_preferences else '{}'::jsonb end as contact_preferences,
  created_at,
  education,
  bar_memberships,
  messaging_public_key
from public.advocate_profiles p
where profile_visibility = any (array['public'::profile_visibility, 'connections_only'::profile_visibility])
  or id = (select auth.uid())
  or exists (
    select 1 from public.connections c
    where c.status = 'accepted'::connection_status
      and least(c.requester_id, c.addressee_id) = least(p.id, (select auth.uid()))
      and greatest(c.requester_id, c.addressee_id) = greatest(p.id, (select auth.uid()))
  );

-- 2. admin_notes -> review_notes -------------------------------------------

alter table public.verification_requests rename column admin_notes to review_notes;

-- Return column renamed, so drop and recreate rather than replace.
drop function public.admin_list_verification_requests();

create function public.admin_list_verification_requests()
returns table (
  id uuid,
  advocate_id uuid,
  full_name text,
  bar_registration_number text,
  bar_council_state text,
  document_storage_path text,
  status public.verification_status,
  review_notes text,
  reviewed_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.is_admin((select auth.uid())) then
    raise exception 'Only admins can list verification requests';
  end if;
  return query
    select r.id, r.advocate_id, p.full_name, r.bar_registration_number, r.bar_council_state,
           r.document_storage_path, r.status, r.review_notes, r.reviewed_at, r.created_at
    from public.verification_requests r
    join public.advocate_profiles p on p.id = r.advocate_id
    order by (r.status = 'pending') desc, r.created_at desc
    limit 100;
end;
$$;

revoke all on function public.admin_list_verification_requests() from public;
grant execute on function public.admin_list_verification_requests() to authenticated;

create or replace function public.admin_set_verification_status(
  request_id uuid,
  new_status public.verification_status,
  notes text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_advocate_id uuid;
begin
  if not public.is_admin((select auth.uid())) then
    raise exception 'Only admins can review verification requests';
  end if;
  if new_status not in ('verified', 'rejected') then
    raise exception 'new_status must be verified or rejected';
  end if;

  update public.verification_requests
  set status = new_status, review_notes = notes, reviewed_by = (select auth.uid()), reviewed_at = now()
  where id = request_id
  returning advocate_id into v_advocate_id;

  if v_advocate_id is null then
    raise exception 'Verification request not found';
  end if;

  update public.advocate_profiles
  set verification_status = new_status,
      verification_notes = notes,
      verified_at = case when new_status = 'verified' then now() else null end
  where id = v_advocate_id;

  perform public.log_audit_event(
    'admin_set_verification_status', 'verification_requests', request_id,
    jsonb_build_object('status', new_status, 'notes', notes)
  );
end;
$$;

revoke all on function public.admin_set_verification_status(uuid, public.verification_status, text) from public;
grant execute on function public.admin_set_verification_status(uuid, public.verification_status, text) to authenticated;

-- 3. No admin rule on the verification-documents bucket --------------------

drop policy if exists "admin can read verification documents" on storage.objects;
