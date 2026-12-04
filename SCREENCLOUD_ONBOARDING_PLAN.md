# ScreenCloud customer onboarding — plan

_2026-12-04 · status: **portal built on branch `feat/screencloud-onboarding` (not deployed)**; see "Build status" at the end · app: [`../mammoth-screencloud-app`](../mammoth-screencloud-app/PLAN.md) (phase 3 there) · ad server 1.3.15 (`max_ad_duration`, `filler`) is on dev-2 only_

## What it is

ScreenCloud customers add the CETV Now app (`mammoth-screencloud-app`) to their own ScreenCloud playlist. They then sign up in this portal so their screens earn ad revenue.

- **Entry:** the ScreenCloud App Store listing and all marketing point to **`screencloud.cetvnow.com`**, a CNAME to this portal.
- **What they set up:** an account, their locations, and one CETV screen per ScreenCloud screen. Each screen is linked by its **ScreenCloud Screen ID**.
- **What they don't need:** they don't order a device. Content, playlists, channels and layouts all stay in ScreenCloud.

The app finds its CETV screen through services' existing `GET /screencloud/config?ext_id=<Screen ID>`. That route looks the screen up by `{ext_id, ext_partner: "ScreenCloud"}`.

## Decisions (2026-12-04)

| | Decision |
|---|---|
| Who is a ScreenCloud customer | Accounts **stay on `platform: "CETV"`** and also get **`ext_partner: "ScreenCloud"`**. Future queries filter on `platform` + `ext_partner`. Screens use the same field names (`ext_partner`, `ext_id`). |
| How it's captured | **At sign-up only**, from the hostname. After that the UI follows `account.ext_partner`, never the host. So logging in at `portal.cetvnow.com`, or joining through an invite link, gives the same ScreenCloud UI. |
| Network | **CETV Network** (`CETV_NETWORK_ID`) for now. It currently routes to the dev-2 ad server, which already has 1.3.15. A separate network is a later option. |
| PX / Vengo ad units | Created through the **Vengo export**, as for every other screen. There's no direct push to Vengo; that's fine for now. Screens are created with `px_enabled`/`vengo_enabled` **off**; the export's enable step (ad-ops `api/vengo-export/enable`) turns them on, as for other portal screens. |
| Telling ops | A **system event** (`system_events`, shown in the ad-ops dashboard notifications) is written when a ScreenCloud customer's screen is created **in the CETV Portal**, so ops know to include it in the next Vengo export. See §6. |
| Welcome email | A **ScreenCloud-specific welcome email**; wording to come later. See §3. |
| Screen ID case | Stored lowercased, and services matches without case (see §2). |
| Ad-free | Doesn't apply; the app only plays ads. Hidden for ScreenCloud accounts. |
| Accounts with both CETV devices and ScreenCloud screens | Not supported now. |
| Payouts | **Stripe Connect** connected accounts. Deferred: either part of onboarding or a prompt after it. |
| Pairing code instead of typing the Screen ID | Later (see "Later"). |

## 1. Domain and sign-up

- **DNS:** add a CNAME for `screencloud.cetvnow.com` → Vercel, then add the domain to the portal's Vercel project.
- **Clerk:** add the domain to the production instance's allowed origins and redirect URLs. It's a subdomain of the same root as `portal.cetvnow.com`, so no separate (satellite) domain should be needed. Check this on the Clerk dashboard.
- **Public landing page** on that host, so the listing doesn't land on Clerk's sign-in:
  - Middleware: on a host starting `screencloud.`, rewrite `/` to a public `/screencloud` page.
  - Add the page to `isPublicRoute` in `middleware.ts`.
  - Content: what CETV Now does on a ScreenCloud screen, how earnings work, then Sign up and Sign in buttons.
- **Sign-up capture:**
  - `app/sign-up` renders `<SignUp unsafeMetadata={{ ext_partner: "ScreenCloud" }} />` when the request host starts with `screencloud.`.
  - The Clerk webhook (`app/api/webhooks/clerk/route.ts`) reads `data.unsafe_metadata.ext_partner`. If it's `"ScreenCloud"`, the account and user are created with `ext_partner: "ScreenCloud"`; `platform` stays `"CETV"`.
  - Only that exact value is accepted.
  - The browser can set `unsafeMetadata`. That's acceptable here: the only effect is the ScreenCloud UI and screen type, with no billing or permissions attached.
- **Fixing a sign-up from the wrong domain:** ops set `accounts.ext_partner` by hand. Optionally, ad-ops can get a toggle for it later.
- **Local dev:** `screencloud.localhost:3000` resolves in Chrome, and the same host check works there.

## 2. Data model

**`accounts`:** add `ext_partner: "ScreenCloud"`. Nothing else changes, and there's still no Stripe customer at onboarding.

**`screens`** created for a ScreenCloud account (onboarding step 2 and Add Screen) have the normal portal fields plus:

| Field | Value | Why |
|---|---|---|
| `ext_partner` | `"ScreenCloud"` | services' lookup |
| `ext_id` | the ScreenCloud Screen ID; set in step 3 or Add Screen, trimmed and **lowercased** | services' lookup |
| `token` | random, generated at creation (e.g. `crypto.randomUUID()`) | services passes `screen.token` to `getConfig`, which returns nothing without one. The app would stay "Not linked". |
| `max_ad_duration` | `15` | ad server 1.3.15: PX asks for ≤15s, and longer VAST ads are rejected |
| `cetv_direct_enabled` | `false` | |
| `ve_enabled` | `false` | |
| `px_enabled`, `vengo_enabled` | `false` | turned on by the Vengo export's enable step once the ad units exist. If PX were on first, its first request would fail every ad-unit name and mark the screen `px_adunit_status: "missing"`, which stops PX until someone clears it. |
| `filler_image_url` | optional, https only | ad server sends it as `filler` on every `/ads` response |
| `audio_enabled` | `false` | the app always plays muted |
| `ad_serving_mode` | `"ad-supported"` | |
| `installCode` | **not set** | there's no device to claim it |

**Unique index** (Atlas):
`{ ext_partner: 1, ext_id: 1 }`, `unique: true`, `partialFilterExpression: { ext_partner: "ScreenCloud", ext_id: { $type: "string" } }`.
- The `$type` part matters. Step 2 creates the screen before the Screen ID is known, and those screens have no `ext_id`. Without it, two such screens would collide.
- **Existing duplicates: fixed 2026-12-04.** One Screen ID, `22094768-d621-4bce-beec-415d91d2f2ab`, was on 4 Apple TV test screens (`client: mammoth-tvos`, which never reads `ext_id`): `66e26e3f…`, `6a8dfa46…`, `6a987769…`, `6a987789…`. Their `ext_id`/`ext_partner` were removed (backup: `~/Documents/cetv-now/screencloud-test-screens-backup-2026-12-04.json`). Re-checked: 3,711 ScreenCloud screens, no duplicates.
- **The index isn't built yet.** Until it is, the portal checks for a taken Screen ID before every write (and also handles a duplicate-key error for when the index exists). Before building it, check that services' FiveStar `POST /screencloud/screens` never re-inserts an existing Screen ID, or that insert would start failing.
- A portal customer entering a FiveStar screen's ID gets the same "already linked" error. That's correct.

**Screen ID case:**
- The portal stores `ext_id` lowercased.
- services' `/screencloud/config` must then match without case. Either lowercase `request.query.ext_id` before the lookup or use a case-insensitive match.
- **Checked 2026-12-04:** all existing ScreenCloud screens have lowercase IDs. The one exception, test screen `68c49bad…` ("@@SC_PLAYER", last request 2026-07-13), was lowercased to `@@sc_player` the same day. So services can simply lowercase `request.query.ext_id` before the lookup.
- Confirm on the test screen what case `context.screenId` arrives in. Matching without case works either way.

Also decide what the new records carry for `tag`. Both portal inserts currently write `tag: "CETVNEWTESTING"`.

## 3. Onboarding (`app/onboarding/`)

The wizard reads `account.ext_partner` (passed from `app/onboarding/page.tsx`).

1. **About You:** unchanged.
2. **Add Location:** unchanged, except the "Does this screen have sound?" question is hidden for ScreenCloud. `POST /api/onboarding/location` creates the location and "Screen 1" in its existing transaction, adding the ScreenCloud fields from §2 (no `ext_id` yet).
3. **Connect ScreenCloud** replaces "Order Device" (`step-screencloud.tsx`):
   - **Screen ID** (required): checked as a UUID (case-insensitive).
   - **Screen name:** optional; defaults to "Screen 1".
   - **Filler image:** optional upload.
   - **Help panel:**
     - "Add the CETV Now app to your playlist as a 15-second item. Until it's linked, the screen shows *Not linked to CETV Now - ScreenCloud {id}*. Copy that ID here."
     - Or: Studio → Screens → the screen → **Screen ID**, not Device ID. Include a screenshot.
   - **New `POST /api/onboarding/screencloud`:**
     - Validates the ID, then sets `ext_id` (and name/filler) on the step 2 screen, which must belong to the account.
     - A duplicate key error is returned as "This ScreenCloud screen is already linked to a CETV Now account".
     - Then runs the same completion as `/api/onboarding/order`: `onboardingComplete`, `onboardingStep: 4`, Clerk `publicMetadata.onboardingComplete`, `sync-mako`, `crawl-business-context`. Instead of `send-welcome-email`, it triggers the **ScreenCloud welcome email** (below).
     - Writes the ops system event (§6).
     - No Stripe and no `device_orders`.
   - **On success:** show "Linked: your screen starts showing ads on the app's next turn." The app checks again every turn while unlinked, so no restart is needed.
   - **Abandoning step 3** routes back to it, as "Order Device" does today. Without a Screen ID the screen is useless.
- **ScreenCloud welcome email:**
  - A separate template and task in `mammoth-trigger-dev`, e.g. `send-screencloud-welcome-email`, same payload as `send-welcome-email`. Or a ScreenCloud branch inside `send-welcome-email` that reads `account.ext_partner`.
  - Wording comes later. It should cover:
    - how the app works in their playlist (a 15s item; ads or their filler);
    - setting a filler image;
    - adding more screens (Add Screen + Screen ID);
    - when and how they get paid (Stripe Connect, once built);
    - where to get help.
  - It must not mention a device shipment.

## 4. Portal UI for ScreenCloud accounts

- **Sidebar** (`components/app-sidebar.tsx`): only **Locations & Screens** and **My Account**. Content Library, Playlists, Channels and Screen Layouts are hidden.
  - The sidebar is a client component, so it gets the account's `ext_partner` from the layout. That could be a small account context, or Clerk `publicMetadata.ext_partner` set by the webhook alongside the DB field.
- **Server-side guard:**
  - `/content`, `/playlists`, `/channels` and `/layouts` redirect to `/screens`.
  - Their APIs return 403 for ScreenCloud accounts. Hiding the links isn't enough.
- **Dashboard:** check for content or device links and hide them.
- **My Account:** hide the billing and subscription parts (they're for ad-free and device customers).
- **Screens page** (`app/screens/screens-page.tsx`), for ScreenCloud screens:
  - **Hide:** Order Device, install code / Activate Screen modal, reboot, reload, set timezone, playlist, layout, audio, ad-free.
  - **Show:** the Screen ID (editable) and the filler image (upload/replace/remove).
  - **Status:** show "Last seen …" from `last_request` (the ad server writes it on every `/ads`). Don't use `connected`, which is socket-based and never true for these screens.
- **Add Screen** (`POST /api/screens`): for a ScreenCloud account, **Screen ID is required** and the filler is optional. The screen gets the §2 fields. It uses the same duplicate error as step 3, and writes the ops system event (§6).
- **Edit Screen ID** (`PATCH /api/screens/[id]`):
  - Re-validate the ID and handle duplicates.
  - The old ScreenCloud screen keeps its cached config for up to 4h, then sees 404 and shows "Not linked".
  - Deleting a screen behaves the same way: the app's next `/ads` call gets a 404, which clears its config.

## 5. Filler image

- **Upload:** reuse the content library's S3 presigned upload.
- **Saved value:** a public **https** URL in `screens.filler_image_url`. The ad server ignores anything that isn't https.
- **Guidance:** 1920×1080 landscape, JPG/PNG/WebP. The app shows it with `object-fit: contain`.
- **Replacing it:**
  - A new upload must get a new URL; don't overwrite the same S3 key.
  - The ad server's `cache_id` is a hash of the URL, so a new URL is a new cache entry.
  - The app picks the change up on its next `/ads`.

## 6. Ops

- **System event for each new ScreenCloud screen:**
  - **Where:** written by the portal into `system_events`, the collection the ad-ops dashboard notifications read (`mammoth-ad-ops-platform/app/api/dashboard/notifications`).
  - **Helper:** add `lib/log-system-event.ts` to the portal, a copy of ad-ops' helper with `source: "mammoth-cetv-portal"`. It never throws: a failed write is logged and doesn't fail the request.
  - **Fires** when a ScreenCloud customer's screen gets its Screen ID **in the CETV Portal**:
    - onboarding step 3 (`POST /api/onboarding/screencloud`);
    - Add Screen (`POST /api/screens`).
  - **Doesn't fire:**
    - at step 2's placeholder "Screen 1", which has no Screen ID yet (abandoned sign-ups would be noise);
    - when a Screen ID is edited;
    - for screens created anywhere else (services' `POST /screencloud/screens` for FiveStar, ad-ops).
  - **Event:**
    ```js
    {
      type: "info",
      message: "New ScreenCloud customer screen: <account name> - <screen name>",
      meta_data: {
        account_id, account_name, screen_id, screen_name,
        location_id, location_name, ext_id,
        onboarding: true | false,  // first screen vs Add Screen
      },
    }
    ```
  - **What ops do with it:** include the screen in the next Vengo export. The export's enable step turns on PX/Vengo.
- **Vengo export:** new ScreenCloud screens go through it to get PX and Vengo ad units. Check that it includes them (they're on the CETV Network, with a location address and lat/long from step 2).
- **No app changes needed.** services' `/screencloud/config` already works for any screen with `ext_partner`, `ext_id` and `token`, apart from the case-insensitive Screen ID match (§2). On first config it marks the screen active and sets `install_date`.
- **Ad server:**
  - The CETV Network routes to dev-2, which runs 1.3.15.
  - When 1.3.15 goes to production (`main-v2`) and the CETV Network moves to a production ad server, these screens move with it.
  - Production ad servers before 1.3.15 ignore `max_ad_duration` and `filler`: PX would ask for 6–30s ads and the app would reject the long ones itself.

## 7. Testing

- **Local portal:** `screencloud.localhost:3000` against the dev Clerk instance and a **non-production `MONGODB_DB`**:
  - sign-up capture;
  - webhook sets `ext_partner`;
  - 3-step wizard;
  - one system event per linked screen (step 3 and Add Screen, none at step 2);
  - ScreenCloud welcome email triggered, device email not;
  - duplicate Screen ID error;
  - hidden nav and 403s;
  - Add Screen / edit / delete.
- **End to end:**
  - One real test signup on production, with a test ScreenCloud screen running the app (`mammoth-screencloud-app.vercel.app`).
  - Check: the app links on its next turn, `/ads` comes from dev-2 with `filler`, and the screen shows "Last seen" in the portal.
  - Never use a real customer's Screen ID: `/screencloud/config` rewrites the screen's `client`, and `/ads` runs real auctions.

## Open questions

- **Welcome email wording** (§3): to be written.

## Later

- **Stripe Connect payouts:** a connected account per ScreenCloud customer, set up in onboarding or prompted after it.
- **Pairing code instead of typing the Screen ID:**
  - While unlinked, the app shows a short code that services maps to the Screen ID.
  - The customer enters the code, which proves they have the screen and avoids typing a 36-character UUID.
  - Until then, ops release a disputed Screen ID by hand.
- **A separate "CETV ScreenCloud" network:** move it to its own ad server and reporting, independent of other portal screens.
- **Accounts with both CETV devices and ScreenCloud screens:** decide per screen by `ext_partner` instead of per account.

## Build status (2026-12-04, branch `feat/screencloud-onboarding`)

**Built in the portal:**

| Plan | Where |
|---|---|
| §1 landing page + `/` rewrite for signed-out visitors on `screencloud.*` | `app/screencloud/page.tsx`, `middleware.ts` |
| §1 sign-up capture | `app/sign-up/.../page.tsx` (`unsafeMetadata`), `app/api/webhooks/clerk/route.ts` (account + user get `ext_partner`) |
| §2 screen fields, Screen ID checks, https filler | `lib/screencloud.ts` (server), `lib/screencloud-shared.ts` (client-safe) |
| §3 step 2 (no sound question; screen gets the §2 fields, no install code) | `step-location.tsx`, `api/onboarding/location` |
| §3 step 3 "Connect ScreenCloud" | `step-screencloud.tsx`, `api/onboarding/screencloud` |
| §4 sidebar (Locations & Screens + My Account only) | `components/app-sidebar.tsx`. The root layout passes `ext_partner`; `layout-wrapper.tsx` looks it up again via `GET /api/account/partner` if the user changes without a full load. |
| §4 page guards (redirect to `/screens`) | `layout.tsx` in `content/`, `playlists/`, `channels/`, `layouts/`; `/`, `/dashboard`, `/setup-screen` |
| §4 API 403s | `rejectScreenCloudAccount()` in content, playlists, channels, layouts, orders, onboarding order/ad-mode/channels, screen activate/reboot/reload/set-timezone |
| §4 screens page | `app/screens/screencloud-screens.tsx`: Screen ID, status/"last seen" from `last_request`, filler, Edit Screen (name, Screen ID, filler), Delete. No Select/playlist/layout. |
| §4 Add Screen | `AddScreenModal` (`isScreenCloud`): Screen ID required, filler optional, no sound question or device order. `POST /api/screens` and `POST /api/locations` (new location) both handle it. |
| §4 edit/delete | `PATCH /api/screens/[id]`: `ext_id`, `filler_image_url`; deleting a ScreenCloud screen moves `ext_id` to `deleted_ext_id`, so the ID can be linked again and services stops finding it. |
| §5 filler upload | `POST /api/screens/filler-upload-url`: JPG/PNG/WebP, new S3 key `asds/screencloud-filler/<account>/…` per upload |
| §6 system event | `lib/log-system-event.ts`; fired from step 3 (`onboarding: true`) and Add Screen (`onboarding: false`) |

**Verified:** `next build` passes. Locally (`dev` DB, Clerk test instance), checked signed-out only: the `screencloud.localhost` landing page and its ScreenCloud sign-up page, and protected pages redirecting to sign-in on both hosts. The signed-in flows (§7) haven't been run.

**Not done yet:**
- `send-screencloud-welcome-email` task in `mammoth-trigger-dev`. The portal triggers it, and until it exists the trigger fails and is only logged. Wording still to come.
- DNS CNAME, Vercel domain, and Clerk allowed origins/redirects for `screencloud.cetvnow.com`.
- services: lowercase `ext_id` in `/screencloud/config`.
- The Atlas unique index (see §2).
- A Studio screenshot for the Screen ID help (the help is text only).
- The landing page copy is a first draft.
- `npm run lint` crashes on loading `eslint.config.mjs` (circular-structure error). The config is unchanged on this branch, so it isn't from this work.
