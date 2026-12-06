# Cinema Conqueror

Book movie tickets and **see the screen from your seat in 3D** before you pay. Indian-style hall (Recliner / First Class / Second Class, cross aisles), works on phones in portrait and landscape.

Live: https://cinema-conqueror.vercel.app

## Stack
Vite · React 18 · TypeScript · Tailwind + shadcn/ui · react-three-fiber · Supabase (auth, Postgres, edge functions)

## Run it
```sh
npm install
cp .env.example .env     # fill in your Supabase URL and anon key
npm run dev              # http://localhost:8080
npm run lint && npx tsc -p tsconfig.app.json --noEmit && npm run build
```

## Database setup (required for real seat locking)
Apply everything in `supabase/migrations/` (Supabase SQL editor or `supabase db push`).
`20261206000000_seat_inventory.sql` adds the `show_seats` table and three functions:

| Function | Purpose |
|---|---|
| `get_taken_seats(show_key)` | seat ids already sold for a show |
| `claim_seats(show_key, seat_ids)` | sells seats to the signed-in user, **all or nothing** (primary key `(show_key, seat_id)` makes double-selling impossible) |
| `release_seats(show_key, seat_ids)` | gives your own seats back if saving the booking failed |

Without the migration the app still works (demo seats only, no locking). Guests (not signed in) can book but their seats are not locked.

## Notes
- Payment is a **demo**: no money moves. Plug in a gateway such as Razorpay before real use.
- Sold seats in the demo hall are generated from a seed per show, so a show looks the same every visit.
- 3D code is lazy-loaded (separate `three` chunk), so the booking pages stay light on phones.
- Architecture write-up: see the system-design document for scaling this to a BookMyShow-sized platform (Redis holds, queues, waiting room).
