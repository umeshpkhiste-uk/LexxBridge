-- Blocking someone ends any connection between the two in the same step.
-- The app deleted it in a second request after saving the block; if that
-- request failed (dropped network), the connection stayed and the blocked
-- person could still read the blocker's phone number through
-- connection_phone_numbers(). Runs as the blocker (not SECURITY DEFINER):
-- RLS already lets either side of a connection delete it.

create or replace function public.end_connection_on_block()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  delete from public.connections
  where least(requester_id, addressee_id) = least(new.blocker_id, new.blocked_id)
    and greatest(requester_id, addressee_id) = greatest(new.blocker_id, new.blocked_id);
  return new;
end;
$function$;

drop trigger if exists blocks_end_connection on public.blocks;
create trigger blocks_end_connection
  after insert on public.blocks
  for each row execute function public.end_connection_on_block();
