-- "We'll review it and let you know" — but approving or rejecting a Bar
-- Council verification request told the advocate nothing: no notification,
-- no push. Same function as before, plus a notification (and so a push) with
-- the result; a rejection carries the admin's reason as its body.
-- SECURITY DEFINER: paste into the Supabase SQL editor (apply_migration declines it).

create or replace function public.admin_set_verification_status(request_id uuid, new_status verification_status, notes text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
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

  -- Titles are matched in the app (notificationText.ts) to show them translated.
  perform public.notify(
    v_advocate_id,
    'verification_result',
    case when new_status = 'verified' then 'Your Bar Council verification was approved'
         else 'Your Bar Council verification was not approved' end,
    case when new_status = 'rejected' then notes else null end,
    jsonb_build_object('kind', 'verification')
  );

  perform public.log_audit_event(
    'admin_set_verification_status', 'verification_requests', request_id,
    jsonb_build_object('status', new_status, 'notes', notes)
  );
end;
$function$;
