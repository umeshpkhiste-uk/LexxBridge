-- connections had no guard beyond "you are one of the two people", so the
-- sender of a request could insert it already 'accepted', accept their own
-- pending request, or point it at someone else — connecting with any advocate
-- without consent (an accepted connection reveals their phone number and
-- connections-only posts). Now: a request always starts 'pending', only its
-- addressee can accept or decline it, and only while it is pending.
-- No signed-in user (server-side maintenance): not checked.

create or replace function public.protect_connection()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending';
    return new;
  end if;
  if new.requester_id <> old.requester_id or new.addressee_id <> old.addressee_id
     or new.created_at is distinct from old.created_at then
    raise exception 'A connection request cannot be moved to other people';
  end if;
  if new.status is distinct from old.status
     and not (me = old.addressee_id and old.status = 'pending' and new.status in ('accepted', 'rejected')) then
    raise exception 'Only the person who received a request can accept or decline it';
  end if;
  return new;
end;
$$;

create trigger connections_protect
  before insert or update on public.connections
  for each row execute function public.protect_connection();
