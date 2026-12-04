# The Girlies Club

Website for **The Girlies Club** — crochet, peinture and broderie workshops for
women in Casablanca ([@the_girlies__club](https://www.instagram.com/the_girlies__club/)).

Built with [Astro](https://astro.build) with standalone Node.js server rendering (`@astrojs/node`).
Everything editable lives in Postgres (embedded PGlite locally, or standard Postgres via `DATABASE_URL`),
and uploaded photos live in `data/uploads`.

## Pages

| Path | What it is |
| --- | --- |
| `/` | Home: hero, next sessions, wall preview, private events, pass, testimonials, FAQ |
| `/calendar` | Month calendar of upcoming workshops (`?month=2026-11`) + the full "coming up" list |
| `/calendar/<id>.ics` | "Add to my calendar" file for one workshop |
| `/reserve/<id>` | Reservation form for one workshop: add friends, pick one or several types each, see the total, use a free-seat reward (joins the wait list when it's full) |
| `/wall` | Every piece made in a workshop, tagged with the maker's Instagram (filter by craft) |
| `/private` | "On se déplace": ask for a private party (no account needed) |
| `/register`, `/login` | One account system for everyone; the **role** decides the dashboard |
| `/dashboard/...` | Everyone's dashboard. What each account sees and may open depends on its role (below) |

## Getting started

```sh
npm install
cp .env.example .env                  # set ADMIN_CODE to something long
npm run dev                           # starts the Astro dev server
```

The database automatically initializes and applies starter content on first run to `data/db/`.
If you want to connect to an external Postgres database, simply set `DATABASE_URL` in `.env`.

## Deploying

Build and run with Node:

```sh
npm run build
node ./dist/server/entry.mjs
```

Environment variables:

| Variable | What it's for |
| --- | --- |
| `SESSION_SECRET` | Signs login sessions. If unset, a random key is used and everyone is logged out on restart. |
| `DATABASE_URL` | (Optional) Standard Postgres connection string. If omitted, embedded Postgres in `data/db` is used. |

## Changing the database

The schema is defined in `db/schema.ts` (Drizzle). After editing it:

```sh
npx drizzle-kit generate --name describe-the-change   # writes a new migration to db/migrations
```

Migrations are automatically applied on server start.

## Roles and dashboards

There is one login (`/login`) and one dashboard address (`/dashboard`). The account's **role** picks
the layout and decides which sections it may open; the URL never does. The rules live in one place,
`src/lib/roles.ts` (`SECTION_ACCESS`): the middleware enforces them and the sidebars are built from
them, so a menu never shows a section the role can't open.

| Role | Layout | What it's for |
| --- | --- | --- |
| `member` | `MemberLayout` (light, personal) | Clients: bookings, calendar, my workshops (photos & reviews), circles, rewards, Girlies Pass, private parties |
| `manager` | `StudioLayout` (dark studio console) | The studio team: overview, door scanner, formats, sessions, reservations, private events, supplies, gift cards, Pass, members, loyalty hand-outs, wall & review approvals |
| `admin` | `StudioLayout` + owner sections | The owner: everything a manager does, plus account details & roles, the loyalty programme, FAQ, site text, mailing list and reports |

- The first account created on an empty database becomes admin.
- Only admins create accounts, change roles, set passwords, pause or delete accounts, and edit the
  loyalty milestones. There is always at least one active admin, and an admin can't pause, demote or
  delete themselves.
- Pages every role can open (Profile) use `DashboardLayout`, which picks the layout from the role.
  Studio pages wrap their content in `StudioPage` (heading + toasts).

## The studio model

The database follows how the workshop runs, from what is taught to what is on the table:

| Table | What it holds |
| --- | --- |
| `workshops` | **Formats** the studio teaches (Glass painting, Crochet a market bag…): craft, level, length, price, seats, what's on the table, what she leaves with, photo. The home page "Pick your craft" tabs read these. |
| `events` | **Sessions**: a format on a date. `workshop_id` links the format (planning from one fills in the details); `visibility` is `public` (on the calendar) or `private` (made for one group, never listed). |
| `reservations` | Seats on a session. Payment can be `unpaid`, `deposit`, `paid`, `pass` (Girlies Pass) or `gift` (gift card). |
| `private_requests` | "On se déplace" requests from `/private` or a member's dashboard: occasion, guests, date, place, format, then status (new → in touch → quote sent → booked → done / declined), quote, deposit, and the private session created from it. |
| `passes` | The Girlies Pass per member: wait list → active (workshops per month, price, renewal) → paused / ended. Bookings paid with the Pass count against the month. |
| `gift_cards` | "Offer a workshop": one seat or an amount, buyer and recipient, paid or not, redeemed on a booking. |
| `supplies`, `workshop_supplies`, `stock_moves` | What's on the shelf, how much one seat of each format uses, and every restock, correction and session's usage. Gives the 14-day prep list and low-stock alerts. |
| `wall_posts.user_id`, `testimonials.user_id` | Photos and reviews members send from **My workshops** after a session they came to. They wait (unpublished) until the team approves them. |

Migration: `db/migrations/20261203120000_workshop_studio` (also seeds the five current formats and a
starter supply list with zero stock).

Migration: `db/migrations/20261204120000_workshop_types_and_loyalty_card` adds workshop types
(`workshop_options`), group bookings (`reservation_guests`, `reservation_guest_options`,
`reservations.total` / `discount`), free-seat rewards (`loyalty_milestones.kind`) and the loyalty card
settings (`loyalty_card_size`, `loyalty_counts`).

| Section | Manages |
| --- | --- |
| Overview | New requests, seats booked in the next 30 days, rewards to hand over, check-ins today, what needs attention (private requests, short supplies, Pass wait list, posts to approve) |
| Workshops | The catalogue, edited in a modal: name, craft, length, seats, and the **types** inside a workshop (e.g. Crochet 300 DH, Painting 250 DH). Each guest picks one or several types and pays the sum. |
| Private events | The pipeline from request to quote, deposit and private session |
| Supplies | Stock, restocks, 14-day prep list, history |
| Gift cards | Sell, mark paid, redeem, cancel |
| Girlies Pass | Wait list and active passes, workshops used this month |
| Reports (admin) | Income by month (bookings, private events, gift cards), seats filled, by craft, top formats, returning members |
| Door scanner | Scan enrolment passes with the phone camera (or type / USB-scan the code) to check guests in |
| Members | Every account: KPIs, smart filters (new, coming up, regulars, reward ready, sleeping, never booked, team), search, sort, paging, CSV export; open someone to edit, pause, delete, adjust circles |
| Loyalty circles | The card the owner designs: circles per card, what fills one (every booking or every check-in), what each number earns (a gift, or a free seat taken off the next online booking), rewards waiting, history |
| Sessions | Dated sessions planned from a workshop, with statuses (draft, open, closed, cancelled, done), seats, price, location |
| Event page | Its guests: confirm, wait list, check-in, payment, WhatsApp message, move, CSV |
| Reservations | Every booking, filterable and searchable |
| Guest list | Everyone who has booked (with or without an account), grouped by phone / Instagram / email |
| Locations | Studios and cafés: area (public), address and map link (sent to guests) |
| The Wall | Photos of finished pieces + the maker's Instagram username |
| Testimonials, FAQ | Content on the home page |
| Site text | Instagram handle, follower count, announcement bar, hero intro, pass price… |
| Mailing list | Sign-ups from the footer, downloadable as CSV |

Photos can be uploaded (JPEG, PNG or WebP, up to 6 MB) or picked from the photos
bundled with the site.

Security notes:

- Passwords are hashed with scrypt; sessions are signed, httpOnly cookies that die when the
  password changes or the account is paused or deleted.
- Cross-site form posts are rejected (Astro's origin check); the JSON APIs only accept
  `application/json`, which a plain cross-site form can't send.
- Reservations lock the event row, so two people can't take the last seat.

## Loyalty circles

No points: every workshop a member is **checked in** at fills one circle.

1. A member books a workshop. Her booking gets a code (`GC-XXXXX`) shown as a barcode, the
   *enrolment pass*, in **My bookings**. Every member also has a *member pass* (`GM-00042`).
2. At the door an admin opens **Door scanner** and scans the pass with the phone camera
   (the browser's BarcodeDetector, or ZXing where it's missing). A pass for a workshop happening
   today checks the guest in at once; another day, a cancelled booking or a wait-listed guest asks
   first. Typing the code, or a USB barcode scanner, works too. Mistakes can be undone.
   Marking a booking "Came" on the event page counts the same.
3. Admins decide what circles earn on **Loyalty circles**: "3 circles → coffee & pastry",
   "10 circles → a free workshop" (optionally *earned again every 10*). Members see the
   milestones on their card. When one is reached, the reward is ready. The admin hands it over
   from the scanner (scan the member pass), the member's page or the loyalty page, and it's recorded
   once per round.
4. Admins can add or remove circles by hand on a member's page (workshops before the site,
   corrections).

Tables: `reservations.checked_in_at` (a circle), `users.bonus_circles` (manual adjustments),
`loyalty_milestones` (what circles earn), `loyalty_redemptions` (rewards handed over).
Logic: `src/lib/loyalty.ts`; barcodes: `src/lib/barcode.ts`; scanner: `src/pages/dashboard/scan.astro`
and `src/pages/api/scan.ts` (managers and admins).

## Code map

- `db/schema.ts` — tables; `db/migrations/` — schema + starter content
- `src/lib/db.ts` — database connection & query helpers (`all`, `get`, `exec`, `transaction`)
- `src/lib/content.ts` — site text, wall, testimonials, FAQ, mailing list
- `src/lib/bookings.ts` — events, statuses, locations, reservations, people
- `src/lib/roles.ts`, `src/middleware.ts` — roles, who may open what, and the route guard
- `src/lib/userAuth.ts` — accounts and sessions
- `src/layouts/MemberLayout.astro`, `src/layouts/StudioLayout.astro`, `src/layouts/DashboardLayout.astro` — the role layouts
- `src/lib/workshops.ts`, `requests.ts`, `passes.ts`, `giftCards.ts`, `supplies.ts`, `contributions.ts`, `reports.ts` — the studio model
- `src/lib/users.ts`, `src/pages/dashboard/members*` — user management
- `src/lib/loyalty.ts`, `src/lib/barcode.ts`, `src/components/member/Pass.astro` — circles, rewards, passes
- `src/lib/images.ts`, `src/pages/media/[id].ts` — local media uploads and serving them
- `src/data/site.ts` — static design copy that isn't managed from the admin
