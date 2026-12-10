-- The feed shows posts (and their comments and reactions) from every
-- advocate, not only connections. Blocks in either direction still hide them.
-- Replaces 0029's connections-only rule; grants from 0029 are kept.

create or replace function public.can_see_posts_of(p_author uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select p_author = (select auth.uid())
    or not exists (
      select 1 from public.blocks b
      where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_author)
         or (b.blocker_id = p_author and b.blocked_id = (select auth.uid()))
    );
$$;
