-- Editing a payment, to-do, meeting, document or communication checked only
-- that the row was yours, not that the case/client it was moved to was:
-- a modified client could attach its own row to another advocate's case
-- (they'd never see it — RLS — but deleting that case cascaded into it).
-- Each UPDATE now requires what its INSERT already does. alter policy keeps
-- the policies' roles (recreating them dropped "to …" once, see 0092).

alter policy "advocate can update own transactions" on public.transactions
  with check (
    (select auth.uid()) = advocate_id
    and (case_id is null or exists (select 1 from public.cases where cases.id = transactions.case_id and cases.advocate_id = (select auth.uid())))
    and (client_id is null or exists (select 1 from public.clients where clients.id = transactions.client_id and clients.advocate_id = (select auth.uid())))
  );

alter policy "advocate can update own tasks" on public.tasks
  with check (
    (select auth.uid()) = advocate_id
    and (case_id is null or exists (select 1 from public.cases where cases.id = tasks.case_id and cases.advocate_id = (select auth.uid())))
    and (client_id is null or exists (select 1 from public.clients where clients.id = tasks.client_id and clients.advocate_id = (select auth.uid())))
  );

alter policy "advocate can update own meetings" on public.meetings
  with check (
    (select auth.uid()) = advocate_id
    and (case_id is null or exists (select 1 from public.cases where cases.id = meetings.case_id and cases.advocate_id = (select auth.uid())))
    and (client_id is null or exists (select 1 from public.clients where clients.id = meetings.client_id and clients.advocate_id = (select auth.uid())))
  );

alter policy "advocate can update own document metadata" on public.documents
  with check (
    (select auth.uid()) = advocate_id
    and (case_id is null or exists (select 1 from public.cases where cases.id = documents.case_id and cases.advocate_id = (select auth.uid())))
    and (client_id is null or exists (select 1 from public.clients where clients.id = documents.client_id and clients.advocate_id = (select auth.uid())))
  );

alter policy "advocate can update own communications" on public.communications
  with check (
    (select auth.uid()) = advocate_id
    and exists (select 1 from public.clients where clients.id = communications.client_id and clients.advocate_id = (select auth.uid()))
    and (case_id is null or exists (select 1 from public.cases where cases.id = communications.case_id and cases.advocate_id = (select auth.uid())))
  );
