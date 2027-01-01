# Choco Boyz Cricket

The Friday cricket app: a landing page for the group, and ball-by-ball scoring that works with no internet at the ground. It installs on a phone like a normal app.

- **Score a match:** players → drag into teams → overs → toss → openers → play
- **Everything else is worked out:** strike, overs, extras, free hits, scorecards, Player of the Match, rankings
- **Fix mistakes:** unlimited undo, any past ball can be edited, and runs can be moved to the right batter
- **Follow along:** every ball reaches every phone at once, with an animation and a written timeline
- **Share:** scorecard as an image, photos with likes, live score on every phone

## Try it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173. It runs in **Local mode**: everything is stored in that browser only. Settings → **Load demo data** fills it with pretend matches, and the same button removes them.

To try the shared version too, run `npm run dev:api` in a second terminal and reload. That starts a temporary database that is empty again after each restart. The passcode is `friday`.

## Put it online (about 20 minutes)

You need free accounts at GitHub (where this code is), Neon (the database), Cloudinary (the photos) and Vercel (the website). You can deploy with Vercel alone first; the app then runs in Local mode until the rest is added.

### 1. Database: Neon

1. Sign up at [neon.tech](https://neon.tech) and create a project. Choose the region closest to you, such as Singapore.
2. Click **Connect**, keep **Connection pooling** switched on, and copy the connection string. It starts with `postgresql://` and contains `-pooler`.
3. Keep it for step 4, where it goes into Vercel as `DATABASE_URL`. Paste only the string, without quotes or `psql` around it.

The tables are created by themselves on every production deploy. If the database cannot be reached, the deploy fails, its build log says why, and the previous version stays online. To create them from a computer instead, put the string in `.env` and run `npm run db:migrate`.

### 2. Group passcode

```bash
npm run hash-passcode
```

Type a passcode of at least 8 characters. It prints two lines, `GROUP_PASSCODE_HASH` and `SESSION_SECRET`. Keep both for step 4. The passcode itself is never stored, so remember it. Anyone who has it can score, add photos and delete.

### 3. Photos: Cloudinary

1. Sign up at [cloudinary.com](https://cloudinary.com).
2. Open **Settings → API Keys** and copy the cloud name, API key and API secret.

### 4. Website: Vercel

1. Sign up at [vercel.com](https://vercel.com) with your GitHub account.
2. **Add New → Project**, then import this repository. Leave the build settings as they are.
3. Open **Environment Variables** and add the first six names listed in `.env.example` with your values.
4. Press **Deploy**. If you add or change variables later, redeploy once.
5. In the project's **Settings → Functions**, choose the region closest to your Neon database.

Open the site, press **Start Match** and enter the passcode. Each phone needs it only once every 90 days.

Never upload `.env` to GitHub. It is already ignored.

### 5. Instant live updates: Cloudflare

Without this step viewers are about 5 seconds behind. With it, a ball shows on every phone the moment it is scored. The live server has its own repository, `Choco-Boyz-Api`; its README has the steps. Afterwards add two variables in Vercel and redeploy:

- `LIVE_URL`: the address Cloudflare gives the live server, ending in `.workers.dev`
- `LIVE_SECRET`: the same long secret you entered at Cloudflare

If the live server is ever down, nothing is lost: phones go back to asking every 5 seconds.

### 6. Visit counter and Telegram

Every opening of the site is counted, and the total stands at the top next to the eye. To also get a Telegram message each time:

1. In Telegram, open **@BotFather**, send `/newbot` and choose a name. It answers with the bot's token.
2. Open your new bot and press **Start**. A bot cannot write to you before that.
3. Open **@userinfobot** and press **Start**. It answers with your ID, a number.
4. In Vercel add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`, then redeploy.

Search engine robots are not counted, and neither are more than 30 visits a minute from one connection.

### 7. Google Search

1. Open [Search Console](https://search.google.com/search-console), choose **URL prefix** and enter the site's address.
2. Choose **HTML tag**. Copy the tag into Vercel as `GOOGLE_SITE_VERIFICATION`, redeploy, then press **Verify**.
3. Under **Sitemaps**, add `sitemap.xml`.
4. Paste the home page address into **URL inspection** and press **Request indexing**.

Every shared photo gets its own page under `/photos` and is added to the sitemap by itself. A clear caption is what makes it findable. Deleting a photo removes it from both.

With your own domain, also set `SITE_URL` to it.

### 8. Install on a phone

- **Android (Chrome):** press **Install App**.
- **iPhone (Safari):** press **Install App** and follow the steps: Share → Add to Home Screen. Apple does not let websites install with one button.

Open it once with internet before going to the ground. After that it works in airplane mode.

## Good to know

- **Only one phone scores at a time.** Others watch live. If its battery dies, someone else opens the match and presses **Take over scoring**. The first phone follows the match by itself when it is back.
- **Runs on the wrong batter?** During a match: More → **Fix a mistake**. Any time later: open the match → **Edit match**. Career totals can be corrected on their own: tap the player → **Edit stats**. That leaves scorecards and ranking points as they are. Tap the ball, then **Wrong batter**. You see both new scores before anything changes. If two names were mixed up, **Swap two players** exchanges their whole batting, or their bowling and wickets, in one innings.
- **If the first phone had balls that were never sent**, everyone keeps the live version. That phone shows “Another phone took over”, where you can compare and choose. The other version is kept under Settings → Saved copies.
- **Backup:** Settings → Export saves everything in one file.
- **Changing the passcode:** run `npm run hash-passcode` again, update both values in Vercel and redeploy. Every phone is then logged out.

## Choices made where the brief was open

| Topic | What the app does |
|---|---|
| Abandoned match | No result and no Player of the Match, but runs and wickets count in stats |
| Common player | Bats and bowls for both teams. Cannot bowl or field while batting. Coming in to bat mid-over means someone else finishes the over. Not counted as winning or losing |
| Nobody allowed to bowl | Normal limits apply, with a "Bend the rule" button so the match never gets stuck |
| Part-overs | Count as one of a bowler's overs |
| Hat-trick | Three wicket balls in a row by the same bowler. A wide in between breaks it |
| Penalty runs | Added to the batting team |
| Super Over | One over, two wickets, and the team that batted second bats first. If tied again, you may play another |
| Byes, or a wicket on byes | Only run out and obstructing are offered |
| Player of the Match | Always from the winning team: the most points, then more runs. After a tie, from either team. Best Batter and Best Bowler can come from either team |
| "Overs" on profiles | Shown as 6-ball overs, whatever the match used |
| Deleting a player | Possible only before their first match. After that they can be archived |
| Balance teams | Uses average points per match. New players count as 25 |

Ranking points are in [`src/engine/points.config.ts`](src/engine/points.config.ts).

## For developers

| Command | Does |
|---|---|
| `npm test` | Scoring engine and API tests (the API runs on an in-memory Postgres) |
| `npm run e2e` | Browser tests: a full offline match, editing, layout at three widths, syncing between two phones, a phone whose battery died. First time: `npx playwright install chromium` |
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm run db:generate` | New migration after changing `server/schema.ts` |

```
src/engine    Pure scoring logic. A match is a list of events; every number is replayed from it
src/lib       IndexedDB, syncing, stores, share image, backup
src/setup     Start Match steps
src/score     Live scoring
src/live      Animations for viewers
src/landing   Landing page and 3D ball
server, api   Hono API, Drizzle schema, validation, login
drizzle       Database migrations
```

The device writes each ball to IndexedDB first and syncs afterwards. A push sends only the events after the last ones the server confirmed, so retries, undo and edits cannot create duplicates.

After saving, the API passes each push to the live server (`LIVE_URL`), which sends it to every open page over a WebSocket.

The drawn players and the duck are cut out by `scripts/film.py`. App icons and small logos are made from the two original logos by `python3 scripts/brand.py`.
