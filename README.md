# WhatsApp Barber Booking

[![CI](https://github.com/ardaasaroglu/whatsapp-barber-booking/actions/workflows/ci.yml/badge.svg)](https://github.com/ardaasaroglu/whatsapp-barber-booking/actions/workflows/ci.yml)

**A $0 booking system for a one-chair barbershop.** Customers book inside WhatsApp in two taps. The barber runs his day from a one-thumb web app on his phone.

**[Try the live demo](https://whatsapp-barber-booking.vercel.app)**: the customer chat runs the real bot engine, and the barber's schedule updates as you tap, entirely in your browser.

![A customer books in two taps in WhatsApp, and the booking appears in the barber's schedule](docs/screenshots/demo-booking.gif)

**Status:** in use at the shop since November 2026. The WhatsApp bot is built and tested; it moves onto the shop's own number once Meta's coexistence onboarding is done.

## How it started

A boring haircut got me thinking. My barber still kept his schedule with a pen and a paper notebook, and bookings kept arriving by phone and WhatsApp while he worked.

So I asked a few questions from the chair. How do bookings reach him? Mostly calls and WhatsApp messages, in the middle of a cut. What happens when the notebook isn't within reach? The booking lives in his memory until it doesn't. How do his customers like to get in touch? Mostly WhatsApp.

By the end of the haircut the solution was clear in my head, so I ran it past him: customers keep messaging him on WhatsApp, a bot offers the free times, and his day lives on his phone instead of on paper. We settled the limits before I left the chair: no monthly cost, his own number, nothing new to learn.

I went home, built it over the weekend and sent it to him. He was impressed at first sight, and it's in active use at the shop.

A real problem, solved in a weekend. Spotting problems like this in everyday life, and actually solving them, is what makes product work feel good.

**Your turn:** open the [live demo](https://whatsapp-barber-booking.vercel.app) on your phone and book a haircut in two taps. If your barber still keeps a notebook, show it to him. Setting it up for a shop takes about an hour and costs $0 a month ([here's how](#deploy-it-for-a-shop)).

This repo is the product thinking behind it as much as the code.

---

## The problem

My barber works alone. Bookings arrive by phone call and WhatsApp message, usually in the middle of a haircut. He stops, dries his hands, finds the notebook (when it is within reach) and writes the booking down.

What that costs him:

* **Interrupted work.** Every booking is a context switch with wet hands and a customer in the chair.
* **Double bookings and lost bookings.** When the notebook isn't at hand, a booking lives in his memory until it doesn't.
* **Slow answers.** A customer who asks for a time at 14:10 hears back after the cut, or never.
* **No single source of truth.** The schedule exists on paper in one place.

The jobs to be done:

* **Customer:** "When I want a haircut, let me lock a time without a phone call."
* **Barber:** "When my hands are busy, let bookings happen without me, and show me my day at a glance."

## Constraints

* **$0 a month** to run. It is a small neighborhood shop.
* **Usable on day one.** No training, no migration project.
* **Zero behavior change for customers.**
* **One thumb, wet hands, two-second glances** for the barber.
* **Turkish** for the barber and his customers. English for this repo.

## The key decision: meet customers where they already are

| Option | What it asks of customers | Verdict |
|---|---|---|
| Native app | Find it in a store, install it, create an account, for one barber | No. Nobody installs an app to book one haircut. Cold start, review cycles, cost. |
| Web booking page | Learn a new link, switch context, fill in a form | No. It adds friction to a habit that already works. |
| Off-the-shelf booking link | The same, plus email fields and a generic flow | No. Built for appointments in general, not for a shop that also takes walk-ins and calls. |
| **WhatsApp bot** | **Nothing new.** They already message him there. | **Yes.** |

Why WhatsApp wins, in product terms:

* **A verified habit, not a hypothesis.** His customers already book over WhatsApp. The demand and the channel are proven. The product removes the human bottleneck inside a behavior that already exists.
* **Zero switching cost.** No install, no account, no new link to remember. Adoption friction is the usual reason tools for small businesses die, so the design removes it rather than fights it.
* **Time to value is the first message.** Whatever a customer writes first, the reply is the open days. There is no onboarding step to drop out of.
* **Distribution is already done.** His number is in every regular's phone. No acquisition channel to build.
* **Safe failure.** If the bot cannot help, the message is still an ordinary WhatsApp message that the barber reads. The worst case is today.

For the barber, a **PWA instead of a native app**: an icon on his home screen, updates without a store, $0. His job is to glance at a schedule and tap, which the web does well.

## What it does

**Customer, in WhatsApp**

* Any first message returns the next 7 days that still have free times.
* Tap a day: every free time appears in the message, and a list opens to pick one. Tap a time: confirmed. **Two taps.**
* The confirmation carries **Change time** and **Cancel** buttons. One active booking per customer; changing swaps the old booking for the new one in a single atomic step.

**Barber, in the web app**

* **An agenda, like a phone calendar's:** the next 14 days in one scroll. Bookings are cards, closed time is a gray block, free time is one quiet line, and a red line marks now. It opens on now and follows the phone's dark mode.
* **One + button** in the thumb zone: add a phone or walk-in booking with an optional name, or close a slot or a range (an errand). Closing over a customer booking is refused and names them, because the bot cannot warn that customer for him.
* **Tap a booking** to call, message on WhatsApp, or cancel (two taps). Cancelling a WhatsApp booking offers **Notify customer**: WhatsApp opens on his phone with an apology already written. He taps send. It costs nothing, because it goes out from his own app, not the API.
* **Search** by name or phone, for the call that starts with "when was I booked?". Turkish letters are optional: "sahin" finds Şahin.
* **Tap a day** to close the shop for it: existing bookings stay, WhatsApp stops offering the day.
* **Settings**: opening hours and weekly days off.

<p>
  <img src="docs/screenshots/chat-tr.png" alt="The customer's booking flow in Turkish" width="260">
  &nbsp;
  <img src="docs/screenshots/barber-tr.png" alt="The barber's agenda in Turkish" width="260">
  &nbsp;
  <img src="docs/screenshots/barber-tr-dark.png" alt="The barber's agenda in dark mode" width="260">
</p>

## What is deliberately not built

| Not built | Why |
|---|---|
| Service types and durations | Every service in this shop takes 30 minutes. A duration engine would add complexity for no gain. |
| Reminders and no-show follow-ups | Messages the business starts need paid templates. Revisit only if no-shows show up in the data. |
| Payments or deposits | Not a pain point for a neighborhood barber. |
| Multiple staff | One chair. |
| Customer accounts or a booking website | They would add back the friction the WhatsApp decision removes. |
| AI and free-text understanding | Taps are faster, cost nothing and never read "5'e" as 05:00 instead of 17:00. |
| Week view, month picker, bottom navigation | One screen does the job. A week of 30-minute slots is unreadable on a phone, bookings open only 14 days ahead, and the + sheet already lists every day's free times. There is one destination, so there is nothing to navigate between. |
| Offline editing | Offline, the app shows the last saved agenda, read-only. The shop has a connection, and the app refreshes the moment it comes back to the front. |

## Design principles

1. **Two taps to book.** Every list row carries its own date and time (`t:2026-11-30T14:30`), so an old message is still tappable and no session state can go stale.
2. **The bot never talks over the barber.** It speaks first once per conversation, answers explicit requests, and leaves everything else to him.
3. **One reply per customer message.** Notices such as "that time was just taken" ride in the next list's text. Calm for the customer, cheap on the message quota.
4. **The database prevents double booking, not the UI.** A unique index on confirmed slots settles any race.
5. **Built for a thumb.** A calm list to read, one + button in the thumb zone, every action in a bottom sheet that drags away like a native one, filled controls instead of outlines, 48px+ targets, and a second tap for anything destructive.

## How the bot decides whether to answer

```mermaid
flowchart TD
  A[WhatsApp message] --> B{Seen this message id before?}
  B -- yes --> Z[Ignore: a webhook retry]
  B -- no --> C{A tap on a bot message, or a booking keyword?}
  C -- yes --> R[Answer: days, times, booking, change or cancel]
  C -- no --> D{Did the barber write by hand in the last 30 min?}
  D -- yes --> Q[Stay quiet]
  D -- no --> E{First message in 6+ hours?}
  E -- yes --> G[Greet, then show open days or the existing booking]
  E -- no --> Q2[Stay quiet: the barber reads it in WhatsApp]
```

Customers also write "on my way", ask about prices and send voice notes. A bot that answers every message with a date list is annoying, and on WhatsApp it is also expensive (see below). So it answers when it is useful and stays quiet otherwise.

## Platform facts that shaped the build

Checked against Meta's documentation in November 2026:

* **Replies are no longer free by default.** Since October 1, 2026 Meta charges for replies inside the 24-hour customer service window, after **1,000 free service messages per business number per month**. Without a payment method, delivery simply stops at the cap. A booking takes about 3 bot messages, so the free tier covers roughly 300 bookings a month, as long as the bot stays out of ordinary chat. That is the economic reason behind the quiet rules.
* **Keeping his WhatsApp app on the same number** (Meta calls it coexistence) is what lets him see every bot conversation on his phone and step in. Meta's docs require the developer to be a Solution Partner or Tech Provider to onboard a number this way. This is the main setup risk, and the rollout plan tests it first.
* **Business-scoped user IDs.** Customers who adopt a WhatsApp username can arrive without a phone number. The bot keys every customer on the business-scoped ID and replies through it when no phone number is present.
* **Hosting terms.** Vercel's free Hobby plan is limited to personal or non-commercial use, and its terms don't define "commercial". This instance is a free tool I built for one person and only he uses it, so it runs on Hobby. If you run it for your own business, pick a plan that clearly allows commercial use: Vercel Pro, or Netlify's free plan (a `netlify.toml` is included).
* **iPhone home-screen apps keep their own cookies**, separate from Safari. A magic link opened in Safari would not sign the installed app in, so sign-in is a one-time PIN typed inside the app, kept for a year.

## Security

* **One PIN, typed once.** The installed app asks for the barber's PIN, then stays signed in for a year with an HttpOnly, HTTPS-only cookie. Changing the PIN signs every device out, for example after a lost phone.
* **Production refuses a weak setup.** Sign-in stays off until the PIN has 6+ digits and `AUTH_SECRET` has 16+ characters.
* **Guessing is capped.** Every try is counted before the PIN is checked, in one atomic step, so a burst of parallel requests cannot slip past the count. Each network gets 5 tries an hour and all networks together get 200 a day: one person can no longer lock the barber out, and an attacker spreading tries over many addresses is still capped. From one network a 6-digit PIN takes about 11 years to guess on average, and about 7 at the daily cap. Phones already signed in keep working throughout.
* **Every schedule endpoint requires the session.** The webhook accepts only payloads signed with the Meta app secret, and the daily check only runs with the cron secret.
* **The demo is isolated.** `/demo` runs in the visitor's browser with made-up data and never touches the shop's schedule.

## Reliability

* **WhatsApp degrades safely.** If the server is down, customers' messages still reach the barber's WhatsApp Business app. The bot just goes quiet.
* **The app opens instantly, even offline.** A service worker keeps the app itself, and the app keeps the last 14 loaded days on the phone. It opens on that copy and refreshes behind it, so a sleeping database never shows as a wait. Without a connection the copy stays, read-only, with the time it was saved.
* **A report every morning.** A Vercel cron (around 09:00 Istanbul) checks the database and the WhatsApp token, counts the last 24 hours (bookings by source, cancellations, bot messages in and out, sign-ins, errors) and the month's WhatsApp messages against the free tier, then sends one Telegram message, all good or not. Errors thrown anywhere on the server are kept in a small log for it. A morning without the message means the server or the cron is down.
* **It stays small.** The same job deletes what nobody needs: log lines after 45 days, WhatsApp message ids after 30, rate-limit counters once their hour, day or month is over, past closed time after 30 days. Bookings are kept as the shop's history.
* **One customer can't drain the free tier.** The bot sends one customer at most 30 replies a calendar month, about ten bookings' worth. Past that it stays out of their chat, which the barber still reads in his WhatsApp app. Deletion requests get their own 5 a month, so no single number can use more than 35 of the 1,000 free messages. The counters are atomic, so a burst cannot overshoot, and they store a keyed hash, never the number.
* **Every call out has a deadline.** Meta and Telegram get 10 seconds. A hung call is logged as a failure instead of holding the request open.
* **Zero-ops database, versioned schema.** Numbered migrations run on the first request after a deploy, each exactly once and in a single transaction; two instances starting together queue on a Postgres lock. A database that is already current costs one query per cold start. The functions run in Frankfurt (`vercel.json`), next to the database and close to Istanbul.
* **Portable.** Plain Next.js and Postgres. Moving hosts is about an hour of work; the only friction is the URL on his home screen and in the Meta webhook settings.

## Baseline

Where the numbers start, so the week-4 review compares against something real.

| Metric | Before the app | Source |
|---|---|---|
| Bookings the bot makes | **0%.** Every booking reaches him as a call or a WhatsApp message, and he writes it down himself. | Observed at the shop |
| Bookings handled at work | Counted in week 1, below. | The app |
| Double and lost bookings | Unknown. Paper keeps no trail of them, which is part of the problem. | Observed at the shop |
| Notebook on the counter | Yes: his only schedule, and sometimes out of reach. | Observed at the shop |
| WhatsApp messages used | 0 of the 1,000 free a month. | The daily report |

Week 1 runs the app alone (see [Rollout](#rollout)), so it doubles as the measured baseline. Every booking is typed in by hand, and each one typed in while the shop is open is a booking he handled mid-work. The bot's share and the interruptions it saves are measured against these days:

```sql
-- Every day before the bot's first booking: bookings typed in, and how many while the shop was open
SELECT (a.created_at AT TIME ZONE 'Europe/Istanbul')::date AS day,
       COUNT(*) AS typed_in,
       COUNT(*) FILTER (WHERE (a.created_at AT TIME ZONE 'Europe/Istanbul')::time
                          BETWEEN s.open_time::time AND s.close_time::time) AS while_open
FROM appointments a CROSS JOIN shop_settings s
WHERE a.type = 'BOOKING' AND a.source = 'BARBER'
  AND a.created_at < COALESCE((SELECT MIN(created_at) FROM appointments WHERE source = 'WHATSAPP'), NOW())
GROUP BY 1 ORDER BY 1;
```

## How success is measured

* **North star: the share of bookings the bot makes.** Initial target: half of all bookings within 4 weeks.

  ```sql
  SELECT source, COUNT(*) FROM appointments
  WHERE type = 'BOOKING' AND created_at > NOW() - INTERVAL '28 days'
  GROUP BY source;
  ```

* **Interruptions avoided:** bot bookings created during opening hours. Each one is a call he didn't take mid-cut.
* **Guardrails:** zero double bookings (guaranteed by the schema), bot messages under the 1,000 free monthly quota, and no customer complaints about the bot.
* **The honest test:** is the notebook still on the counter after two weeks?

## Rollout

1. **Week 1: the app alone.** He drops the notebook and types phone and WhatsApp bookings in by hand. The schedule experience gets proven with no dependency on Meta.
2. **In parallel: the WhatsApp setup.** A Meta business portfolio in the shop's name, with coexistence tested on a spare number before his real one.
3. **Week 2: the bot goes live** for regulars. Greeting and away messages in his WhatsApp Business app are switched off, so customers never get two replies.
4. **Week 4: review the numbers above.** Paid reminders are considered only if no-shows appear in the data.

## Architecture

```
Customer ─ WhatsApp ─ Meta Cloud API ─▶ /api/webhook ─▶ bot engine ─┐
                                                                    ├─▶ Postgres (Neon)
Barber ─ PWA (Next.js) ─▶ /api/agenda, /api/slots, ... ─▶ services ──┘
```

* **Next.js 16** (App Router, TypeScript, Tailwind CSS 4): one repo for the barber app, the webhook, the API and the legal pages.
* **Neon** serverless Postgres in production, **PGlite** (Postgres compiled to WebAssembly) for local development and tests, so `npm run dev` needs no setup.
* **Meta WhatsApp Cloud API v26.0.**
* **A framework-free core** in `src/core`: Istanbul time, slots, the bot engine and the barber's use cases. The same code runs on the server, in the tests and in the browser demo, so the demo cannot drift from production.

Eight tables:

| Table | Holds |
|---|---|
| `appointments` | Bookings and closed slots, one row per 30-minute slot. A partial unique index allows one confirmed row per start time. |
| `shop_settings` | Opening hours and weekly days off (a single row). |
| `shop_closures` | One-off closed days. |
| `wa_contacts` | Per customer: last message time (conversation gaps) and the barber takeover pause. |
| `wa_processed_messages` | WhatsApp message ids, so a retried webhook is processed once. Echoes of the barber's own messages are marked, so the report counts only customer messages. |
| `rate_limits` | Atomic counters: sign-in tries per network and per day, bot replies per customer per month. Keys hold a keyed hash, never an address or a number. |
| `schema_migrations` | Which numbered migrations this database has had. |
| `app_log` | Errors, sign-ins, WhatsApp sends and reply-cap hits, counted by the daily report and kept 45 days. |

```
src/
  core/        domain logic: time.ts, slots.ts, bot.ts, service.ts, copy.ts (Turkish and English)
  server/      Postgres repo, auth, rate limits, WhatsApp adapter, numbered migrations
  app/         pages, API routes, webhook, manifest, icons, /gizlilik privacy page
  components/  barber app (barber/: schedule, sheets, search), PIN screen, demo (chat simulator, phone frames)
tests/         119 tests: bot rules, agenda grouping, booking races, sign-in limits, the API routes and webhook end to end, migrations, search, the daily report, both storage backends
```

## Run it locally

```bash
npm install
npm run dev     # http://localhost:3000 (PIN 1234). /demo for the simulator.
npm test        # the same contract tests run on the in-memory store and on real Postgres
```

Useful demo links: `/demo?lang=tr`, `/demo?bare=1&view=barber` (full screen, good on a phone), `/demo?autoplay=1`.

![The demo page: the customer's chat and the barber's schedule side by side, in English or Turkish](docs/screenshots/demo-en.png)

## Deploy it for a shop

About an hour, $0 a month.

1. **Hosting.** Import the repo into [Vercel](https://vercel.com) and set `SHOP_NAME` and `LOCALE` (all variables are described in [`.env.example`](.env.example)).
2. **Database.** In the Vercel project, open Storage, add Neon (free) and connect it. Pick the region nearest your shop (Frankfurt for Istanbul), turn off Neon Auth (the app has its own PIN), and set the environment variable prefix to `DATABASE` so the app receives `DATABASE_URL`. The app creates its tables on first run.
3. **Secrets.** Add `BARBER_PIN` (6+ digits, the PIN you give the barber) and `AUTH_SECRET` (16+ random characters), then redeploy. If the dashboard asks for your authenticator code before a deploy, a push to `main` deploys too.
4. **The barber's phone.** Open the site, enter the PIN, then Add to Home Screen.
5. **Daily report.** Add `CRON_SECRET` (random), `TELEGRAM_BOT_TOKEN` (from @BotFather) and `TELEGRAM_CHAT_ID`, and send `/start` to the bot once. To get a report right away: `curl -H "Authorization: Bearer <CRON_SECRET>" "https://<your-site>/api/health"`. On Neon's free plan, also fix the compute size at 0.25 CU, so the 100 free compute hours a month cover about 400 hours awake.
6. **WhatsApp.**
   * Create a Meta business portfolio **in the shop's name** (you as an admin), so the number stays the shop's.
   * Create a Meta app with the WhatsApp product and connect the number. To keep the WhatsApp Business app on the same number, onboard it with coexistence through Embedded Signup. Try it on a spare number first.
   * Webhook URL `https://<your-site>/api/webhook`, verify token `WHATSAPP_VERIFY_TOKEN`, subscribed fields `messages` and `smb_message_echoes`.
   * Set `WHATSAPP_ACCESS_TOKEN` (a system user token), `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_APP_SECRET`.
   * Privacy policy URL `https://<your-site>/gizlilik` (or `/privacy`), then switch the app to Live.
   * In the WhatsApp Business app, turn off greeting and away messages.

The privacy pages double as the KVKK information notice required in Türkiye. Have them reviewed for your own shop.

## Privacy

No customer data lives in this repo. The demo runs in the browser with fictional names and never touches WhatsApp or a database.

Customers delete their own data. Writing "verilerimi sil" (or "delete my data") to the shop's number asks once, then erases their bookings, name and number, as the privacy notice promises.

## License

MIT. Built by Arda Asaroğlu.
