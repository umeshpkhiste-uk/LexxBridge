-- The app offers Edit for 15 minutes and "Delete for everyone" for 24 hours
-- after sending, but only the app checked: a modified client could edit or
-- delete its own old messages at any time. Same function as live, plus both
-- windows, with slack for a phone clock that's slightly off and for the edit
-- box opened just inside the window (edit: 20 min, delete: 25 h).
-- Not SECURITY DEFINER; still pasted into the Supabase SQL editor by hand.

create or replace function public.protect_message_ownership()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  me uuid := (select auth.uid());
begin
  if new.id <> old.id or new.sender_id <> old.sender_id or new.conversation_id <> old.conversation_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Cannot reassign a message to a different sender, conversation or time';
  end if;
  if me <> old.sender_id and (
    new.content is distinct from old.content
    or new.nonce is distinct from old.nonce
    or new.is_deleted is distinct from old.is_deleted
    or new.edited_at is distinct from old.edited_at
    or new.reply_to_id is distinct from old.reply_to_id
    or new.attachment_path is distinct from old.attachment_path
    or new.attachment_kind is distinct from old.attachment_kind
    or new.attachment_name is distinct from old.attachment_name
    or new.attachment_size is distinct from old.attachment_size
    or new.attachment_mime is distinct from old.attachment_mime
  ) then
    raise exception 'Only the sender can edit or delete a message';
  end if;
  if me = old.sender_id and new.read_at is distinct from old.read_at then
    raise exception 'Only the recipient can mark a message as read';
  end if;
  if old.is_deleted and (not new.is_deleted or new.content is distinct from old.content) then
    raise exception 'A deleted message cannot be restored or edited';
  end if;
  if me = old.sender_id and new.is_deleted and not old.is_deleted
     and old.created_at < now() - interval '25 hours' then
    raise exception 'Messages can only be deleted for everyone within 24 hours of sending';
  end if;
  if me = old.sender_id and not new.is_deleted and new.content is distinct from old.content
     and old.created_at < now() - interval '20 minutes' then
    raise exception 'Messages can only be edited within 15 minutes of sending';
  end if;
  if me = old.sender_id and not new.is_deleted and new.content is distinct from old.content
     and exists (
       select 1
       from public.conversations c
       join public.blocks b
         on (b.blocker_id = c.participant_one_id and b.blocked_id = c.participant_two_id)
         or (b.blocker_id = c.participant_two_id and b.blocked_id = c.participant_one_id)
       where c.id = old.conversation_id
     ) then
    raise exception 'You can''t edit messages in this chat';
  end if;
  return new;
end;
$function$;
