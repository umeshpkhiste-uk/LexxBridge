-- Blocking says "They won't be able to message you", and 0046 stops a
-- blocked advocate from connecting or starting a conversation, but the
-- messages insert policy (0017) never looked at blocks: in a conversation
-- that already existed, a blocked advocate could keep sending messages.
-- Same rule as starting a conversation: no messages while either has
-- blocked the other. Sender and membership checks are unchanged; the
-- policy's roles are kept (alter policy).
alter policy "advocate can send messages in own conversations" on public.messages
  with check (
    (select auth.uid()) = sender_id
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and ((select auth.uid()) = c.participant_one_id or (select auth.uid()) = c.participant_two_id)
        and not exists (
          select 1 from public.blocks b
          where (b.blocker_id = c.participant_one_id and b.blocked_id = c.participant_two_id)
             or (b.blocker_id = c.participant_two_id and b.blocked_id = c.participant_one_id)
        )
    )
  );
