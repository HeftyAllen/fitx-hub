# Moving Kilojoy data from Firestore to PostgreSQL

Firebase keeps: sign-in, photo storage, push notifications. PostgreSQL (Supabase project `fitx-journey`) holds everything else.

## How it works
- Pages import database functions from `src/lib/data/firestore.ts`. `VITE_DATA_BACKEND=postgres` switches what is behind them; leave it out and Kilojoy runs on Firestore as before.
- The database can only be reached through `fitx_get`, `fitx_query` and `fitx_commit`, which apply every access rule (`supabase/migrations/*_fitx_access_rules.sql`, a translation of `firestore.rules`). Change both together until Firestore is retired.
- Roles, invitations, plans and feature settings are also copied back to Firestore after each change, because Firebase photo rules, push and food search look there.

## Checks
- `npm run test:postgres` (needs a local PostgreSQL; set PGHOST, PGPORT, PGUSER) and `npm run test:postgres:e2e`.

## Switch-over
1. Supabase > Authentication > Third-party Auth: add Firebase, project ID `fit-x-journey`.
2. Add the copying admin's Firebase ID: `insert into fitx.config values ('import_uid', '<id>');`
3. On localhost, still on Firestore, open `/admin/move-data` and run the copy. It must report that all records match.
4. Set `VITE_DATA_BACKEND=postgres` in `.env.local` and use the app. This changes PostgreSQL only, apart from the role and plan records above.
5. For the real switch, publish by moving `codex/branding-feature-access-upgrade` up to this branch; the workflow builds with `VITE_DATA_BACKEND=postgres`. Then sign in as the copying admin on the live site, open `/#/admin/move-data` and copy. Records changed in the new version are left alone, new and changed ones come across, and ones deleted in the old version go (`20261226080000_fitx_catch_up.sql`). It must report that all records match. Until then anyone the copy missed brings their own records across when they sign in. Copy again a day later, for anything saved from an old tab.
   Then mark who finished setup, which older accounts never recorded: `update fitx.docs u set data = u.data || jsonb_build_object('onboardingCompleted', exists (select 1 from fitx.docs p where p.path = u.path || '/profile/data' and coalesce(p.data->>'goalType','') <> '')), version = nextval('fitx.version_seq') where u.parent = 'users' and not u.data ? 'onboardingCompleted';`
   Each member's 14 trial days start when they first open the new version.
6. The `catalog` server function reads two secrets from Vault on the database project (Integrations > Vault): `SPOONACULAR_KEY` and `RAPIDAPI_KEY`. Without them recipes and exercises say they are unavailable.
7. Remove `import_uid` and empty `fitx.moved`. Publish Firestore rules that refuse writes outside the mirrored records, so an old open tab can't save to the wrong place. Keep the old data for at least a month, then delete it: the privacy policy promises that a deleted account leaves nothing behind.
8. Before launch, add the registered business name and support email under Platform settings > Brand studio. The privacy policy and terms (`src/lib/legal.ts`) print them. Have a lawyer read both.

## Going back
Deploy without `VITE_DATA_BACKEND`. Anything saved in PostgreSQL after the switch would need copying back first.
