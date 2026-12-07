-- 1. SECURITY HOLE: public_advocate_profiles and advocate_network_stats are
-- simple views, so Postgres lets writes pass through them to
-- advocate_profiles. They run as their owner (security_invoker = false),
-- which bypasses RLS, and anon/authenticated held INSERT/UPDATE/DELETE on
-- them. Anyone with the public anon key could rewrite or delete any
-- advocate's profile, including messaging_public_key (redirecting new E2E
-- messages to themselves). The app only ever reads views: take every write
-- privilege off all of them.
--
-- 2. "Connections only" profiles (Settings: "You appear in search, but only
-- connections see your full profile") were shown in full to everyone. They
-- now show only name, headline, place, photo and verified badge to anyone
-- who isn't a connection; the rest reads as empty, like an unfilled profile.

create or replace view public.public_advocate_profiles
with (security_invoker = false) as
select
  p.id,
  p.full_name,
  p.headline,
  case when f.full_profile then p.about end as about,
  p.city,
  p.state,
  case when f.full_profile then p.languages else '{}'::text[] end as languages,
  case when f.full_profile then p.practice_areas else '{}'::text[] end as practice_areas,
  case when f.full_profile then p.courts else '{}'::text[] end as courts,
  case when f.full_profile then p.years_of_experience end as years_of_experience,
  case when f.full_profile then p.website end as website,
  p.profile_photo_url,
  (p.verification_status = 'verified'::verification_status) as is_verified,
  case when f.full_profile and p.contact_info_visible then p.contact_preferences else '{}'::jsonb end as contact_preferences,
  p.created_at,
  case when f.full_profile then p.education else '[]'::jsonb end as education,
  case when f.full_profile then p.bar_memberships else '{}'::text[] end as bar_memberships,
  p.messaging_public_key
from public.advocate_profiles p
cross join lateral (
  select
    p.id = (select auth.uid())
    or exists (
      select 1 from public.connections c
      where c.status = 'accepted'::connection_status
        and least(c.requester_id, c.addressee_id) = least(p.id, (select auth.uid()))
        and greatest(c.requester_id, c.addressee_id) = greatest(p.id, (select auth.uid()))
    ) as connected_or_self
) s
cross join lateral (
  select p.profile_visibility = 'public'::profile_visibility or s.connected_or_self as full_profile
) f
where p.profile_visibility = any (array['public'::profile_visibility, 'connections_only'::profile_visibility])
   or s.connected_or_self;

revoke insert, update, delete, truncate, references, trigger on
  public.public_advocate_profiles,
  public.advocate_network_stats,
  public.post_stats,
  public.comment_stats,
  public.case_timeline,
  public.case_financial_summary,
  public.client_financial_summary
from anon, authenticated;
