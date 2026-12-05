-- Foreign keys with no index behind them: deleting an account, a community
-- message or a chat had to scan these tables row by row (ON DELETE
-- CASCADE / SET NULL looks rows up by the referencing column). Small
-- tables today, so plain CREATE INDEX is instant.
create index if not exists community_message_payloads_recipient_id_idx on public.community_message_payloads (recipient_id);
create index if not exists community_messages_sender_id_idx on public.community_messages (sender_id);
create index if not exists community_messages_reply_to_id_idx on public.community_messages (reply_to_id);
create index if not exists conversation_clears_conversation_id_idx on public.conversation_clears (conversation_id);
create index if not exists conversation_pins_conversation_id_idx on public.conversation_pins (conversation_id);
create index if not exists payment_idempotency_keys_transaction_id_idx on public.payment_idempotency_keys (transaction_id);

-- 0063 wrote auth.uid() bare, so Postgres re-evaluated it for every case row;
-- (select auth.uid()) is evaluated once per statement. Same rule, same role.
alter policy "advocate can delete own cases" on public.cases using ((select auth.uid()) = advocate_id);
