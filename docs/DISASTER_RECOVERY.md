# Disaster recovery

How to get LexxBridge back if something is lost: the database, the web app, secrets or the domain.
[`ROLLBACK.md`](ROLLBACK.md) covers undoing a bad release; this file covers rebuilding.

## 1. Backups

The Supabase Free plan keeps **no automatic backups**. Until the project moves to Pro (daily
backups, 7 days kept), take one yourself:

```bash
bash scripts/backup-db.sh          # roles.sql, schema.sql, data.sql in ~/LexxBridge-backups/<date>/
```

- How often: at least weekly, and always before running a migration by hand.
- Keep a second copy off this Mac (an encrypted drive or encrypted cloud folder). The files hold
  every advocate's personal and practice data.
- **Delete backups older than 30 days, from both places.** The Privacy Policy (§8) and the
  account-deletion page promise that deleted data leaves backups within 30 days (DPDP Act §8(7)).
  Check `~/LexxBridge-backups/` monthly and remove any dated folder older than 30 days.
- Not included: Storage files (photos, documents, verification IDs). Download those from
  Dashboard → Storage if you need them too.

## 2. Test a restore (do this once a quarter)

A backup that has never been restored is not known to work. Restore into a **throwaway** database,
never the live one:

1. Create a new, empty Supabase project (Free is fine), or run one locally with
   `supabase start` (needs Docker).
2. Load the backup into it:
   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' --file data.sql \
     --dbname "<connection string of the throwaway database>"
   ```
3. Check it: row counts in `advocate_profiles`, `clients`, `cases` and `transactions` match the
   live dashboard.
4. Delete the throwaway project. Record the date and result in section 5.

## 3. Rebuild everything

| Lost | How to get it back |
|---|---|
| Database | New Supabase project → restore as in §2, but into it → update `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` in Vercel and EAS → redeploy. |
| Edge Functions | `supabase functions deploy <name>` for each folder in `supabase/functions/`. |
| Edge Function secrets | Set again in Dashboard → Edge Functions → Secrets: `INTERNAL_FUNCTION_SECRET`, `RESEND_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_ID`. Generate new values where the provider allows. |
| Vault secret | `internal_function_secret` in Supabase Vault, same value as `INTERNAL_FUNCTION_SECRET`. |
| Auth settings | Dashboard only: Site URL, Redirect URLs (`lexxbridge://**` and the web domain), SMTP, email templates. See [`AUTH.md`](AUTH.md). |
| Web app | Vercel redeploys from GitHub `main`; or a new Vercel project linked to the repo with the two `EXPO_PUBLIC_*` variables. |
| Domain / DNS | Registrar: point `lexxbridge.app` at Vercel again. Email (Resend): `send.lexxbridge.app` SPF/MX, `resend._domainkey` DKIM, `_dmarc` TXT. |
| Razorpay webhook | Razorpay Dashboard → Webhooks → URL `…/functions/v1/razorpay-webhook`, same secret as `RAZORPAY_WEBHOOK_SECRET`. |

## 4. Drill (twice a year)

Walk through §2 and the "Database" and "Edge Functions" rows of §3 against a throwaway project,
with a timer. Note anything missing from this page and fix the page.

## 5. Log

| Date | What was tested | Result | Time taken |
|---|---|---|---|
| | | | |
