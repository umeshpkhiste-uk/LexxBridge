-- protect_message_ownership (0025) stopped the other participant changing a
-- message's text and attachment, but not:
--  * its nonce: the recipient could overwrite it, so the sender's message no
--    longer decrypted for either side (chat history destroyed);
--  * created_at: either participant could backdate any message;
--  * read_at: a sender could mark their own message as read.
-- It also let a blocked advocate keep editing old messages (0099 only stopped
-- new ones). Deleting your own message still works when blocked.

create or replace function public.protect_message_ownership()
returns trigger
language plpgsql
set search_path = public
as $$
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
$$;
