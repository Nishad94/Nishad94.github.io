# nishad://multiverse

**One life. Many branches.** — the source behind [nishad.ai](https://nishad.ai).

A single-page, nerdy personal site by **Nishad** that frames a career/life as a
git commit graph: canonical timeline, alternate branches, a tongue-in-cheek "Gmail
Branching Hypothesis," an interactive shell, and an in-browser LLM you can talk to.

---

## Tech stack

- **Static site**: the homepage remains vanilla HTML/CSS/JS. A small Node build converts Markdown posts into HTML and copies the existing site to `_site/`.
- **Hosting**: GitHub Pages (`Nishad94/Nishad94.github.io`), served over HTTPS.
- **Custom domain**: `nishad.ai`, DNS managed at GoDaddy (apex `A` records → GitHub Pages,
  `www` `CNAME` → `nishad94.github.io`). The `CNAME` file in this repo pins the domain.
- **AI terminal**: self-hosted Qwen3.5-9B served by llama.cpp on a Windows laptop through
  a narrow Cloudflare-to-loopback gateway, with browser-local WebLLM/WebGPU fallback
  and an optional bring-your-own-key path to the OpenAI API.

The public site stays static. Optional AI and Insights analytics services are separate Workers.

The semantic router distinguishes general questions from questions about Nishad
or this site. General answers use a separate general-purpose prompt, no profile
or personal-source excerpts, and only general conversation history. Personal/site
answers retain the complete coarse employment and education timelines from
`ontology.js`, ordered oldest to newest (durations and country only, no calendar
dates), with internships and undocumented gaps distinguished, even when no
additional retrieval is needed. Detailed technical highlights remain
query-relevant; no separate résumé copy is maintained in the UI.
The initial source router still sees the public source catalog and bounded
conversation context to resolve follow-ups; answer and web-intent requests are
filtered to the selected scope. Public-web addenda inherit that scoped prompt.
Explanatory answers normally aim for 150-300 substantive words with relevant
specifics and evidence; simple factual answers stay brief. Self-hosted chat has
a bounded 768-token output budget, separate from routing and structured reports.

The terminal command `trajectory [focus]` (also in the command palette) explores
three evidence-based career possibilities using those documented facts. Each
path cites supporting experience and a next step or evidence gap. These are
scenarios, not predictions: no invented goals, promotions, employers, salaries,
timelines or hiring probabilities, and no live external-data lookup.

**Windows 11 ARM64 and x64 laptops can also host the model locally**, without
the Mac, using Qwen3-4B, llama.cpp and the Python gateway. In PowerShell 7.2+
from a retained checkout, run:

```powershell
.\inference\windows\Bootstrap-Inference.ps1 -CheckOnly
.\inference\windows\Bootstrap-Inference.ps1
.\inference\windows\Bootstrap-Inference.ps1 -CheckOnly
```

Normal bootstrap downloads missing private runtimes/model files, installs
current-user sign-in recovery, and starts the services. Expect `Ready`,
`ModelReady`, and `GatewayReady` to be `True`. It does not publish a tunnel or
switch nishad.ai to this laptop. See the
[Windows setup and troubleshooting runbook](inference/README.md#windows-local-hosting-quick-start)
before running it, especially if recovery is registered from another checkout.
Public laptop hosting uses a separately authorized Worker/tunnel setup.
Terminal chat and inference metrics use the laptop Worker; web search stays on
the shared Worker, and reports remain Mac-only by default. Local installation
alone never changes these public routes.
Bootstrap retains the smaller Qwen3-4B baseline. The live laptop opts into
Qwen3.5-9B through its private model profile; see the runbook's
[larger-model trial and cutover](inference/README.md#isolated-larger-model-trial)
for verified weights, persistence, latency tradeoffs, and rollback.

For a complete **local-only** site trial with laptop chat and live metrics, run
`npm run preview:inference` after bootstrapping inference, then open
`http://127.0.0.1:8000/` and `/metrics/`. The development proxy keeps gateway
credentials server-side and contacts only loopback; no Mac or public tunnel is
needed. See [new-machine bootstrap and recovery](MEMORY.md).

### Insights analytics

Insights measures traction, what visitors enjoy on the site and in the games, and
where they drop off ([issue #121](https://github.com/Nishad94/Nishad94.github.io/issues/121)).

- **Tracker:** `assets/insights.js` (dependency-free core) and
  `assets/insights-consent.js` (Turn off control and EU prompt) load on the
  homepage, blog, articles, games and Studio. They record page views, homepage
  sections, engaged time (visible and active within 30 s), article read depth,
  allowlisted CTA clicks, allowlisted terminal command names, game start /
  progress / end and the last section before leaving. Batches are sent at most
  once a minute, plus on section change, tab hide and page hide.
- **Privacy:** on by default with a **Turn off** control; Global Privacy Control
  and Do Not Track send nothing; EU/EEA/UK/CH visitors are counted with no stored
  ID until they accept a one-time prompt. IDs are random (90-day visitor,
  30-minute session); no fingerprints, cookies or stored IPs. Every value is
  allowlisted in `assets/insights-catalog.js`. Details:
  [analytics-privacy.html](analytics-privacy.html).
- **Collection:** the separate `nishad-insights` Cloudflare Worker
  (`worker/insights-worker.js`) writes to Analytics Engine (three-month
  retention) and rolls daily aggregates without IDs into D1 at 00:30 UTC.
  Deploy and rollback: [worker/README.md](worker/README.md#insights-worker-nishad-insights).
- **Dashboards:** the public Activity tab shows headline totals from
  `/v1/public`. The owner-only **https://nishad.ai/insights/** page (the
  `/dashboard_metrics` alias redirects there) asks for the owner key, keeps it
  in sessionStorage and shows traction, sources, sections, games (funnel, quit
  points, loved features, modes, play time), drop-off, blog reading, terminal
  use, countries, devices including the iPhone vs Android split, and CTA clicks
  for today, 7, 30 or 90 days, or all time. "Exclude my visits" tags this
  browser's events as the owner's.

The earlier self-hosted Go + PostgreSQL dashboard in `dashboard/` is inactive;
its `deployment.js` URLs are empty. No credentials or analytics data are copied
to `_site/`.

---

## AdSense ownership verification

The homepage includes the owner's public `google-adsense-account` meta tag, and
the build publishes the matching `/ads.txt`. These verify ownership/authorized
selling; they do not mean Google has approved the site or that ads are enabled.
`ADSENSE_CLIENT` and `ADSENSE_SLOT` in `deployment.js` remain empty. After these
files are live, select **Meta tag** in AdSense, confirm placement, click **Verify**,
then **Request review**. Actual ads require approval, an ad unit, appropriate
advertising consent/privacy handling, and a placement review before activation.

## Technical blog: write Markdown, publish through GitHub

The blog lives at `/blog/` (`/blog` redirects there), with durable article URLs at
`/blog/<filename-without-md>/`. **Blog** sits beside Home in the primary navigation,
including the mobile bottom bar and Builder Mode, and labels the homepage post
collection. The terminal's `blog` command and command palette open it too.
Posts render as complete HTML, including
their table of contents, heading anchors, and code highlighting, without JavaScript.
JavaScript only adds copy buttons. Articles have canonical/description/social metadata
and appear in `/sitemap.xml`; unknown or unpublished URLs return a custom 404.

### Write a post

1. Copy `posts/post-template.md` to `posts/your-stable-slug.md`.
2. Replace its metadata and body. Keep `draft: true` until ready.
3. Preview, then change `draft` to `false` and commit the Markdown file and any images.
   Once the one-time Pages setup below is done, merging/pushing to `master` builds and
   publishes automatically. There is no post index to maintain.

Metadata is **JSON between `---` lines**, not YAML. All five fields are required:

```markdown
---
{
  "title": "Your article title",
  "date": "2026-10-07",
  "description": "A short plain-text summary for the listing and search results.",
  "tags": ["engineering", "distributed systems"],
  "draft": true
}
---

Your introduction.

## First section

Your Markdown content.
```

- Filenames must use lowercase letters, numbers and single separating hyphens.
  **Keep published filenames stable**: renaming changes the permalink.
- `date` is a real `YYYY-MM-DD` calendar date, displayed in UTC; newest dates appear
  first, with slug order breaking ties. A future date does **not** schedule publication:
  `draft: false` publishes on the next deployment.
- The layout supplies the H1/title. Use `##` for sections and `###` for subsections.
  These appear in an accessible, collapsible table of contents with stable heading links.
- Supported: paragraphs, emphasis, quotes, ordered/unordered lists, inline code,
  fenced/indented code, links, images, and Markdown tables. Fences labeled `bash`,
  `javascript`/`js`, `typescript`/`ts`, `json`, or `python`/`py` get build-time
  highlighting; unknown languages remain safely escaped plain text with a label.
- Put images in `assets/blog/`, using descriptive alt text and root-relative paths,
  e.g. `![System architecture](/assets/blog/architecture.png)`. Link to other articles
  using `/blog/their-slug/`, not a relative Markdown filename.
- Raw HTML is displayed as text. Script/data/file URLs and protocol-relative links
  are not rendered as links/images. HTTPS, HTTP, mailto, local paths and fragments work.
- Drafts are validated but excluded from HTML, listing, sitemap and deployment artifact.
  **Drafts in this public Git repository are not private.** Never commit secrets.
- Missing fields, invalid dates, malformed JSON, empty bodies, or stray files inside
  `posts/` fail the build with a filename-specific error. An empty posts directory
  produces a genuine “No posts published yet” page.

The first article, **Build a Privacy-First OpenClaw Image Stream**, is the author's
supplied twelve-chapter tutorial. Its body and code are preserved as provided; the
original H1 is stored as the metadata title rather than duplicated in the article.
`post-template.md` remains unpublished.

### Preview and validate

Use Node 22+ and Python 3:

```bash
npm ci
npm run preview
# http://127.0.0.1:8000/blog/
# http://127.0.0.1:8000/blog/privacy-first-openclaw-image-stream/
```

Preview builds once, then serves `_site/`. After edits, stop and rerun it, or run
`npm run build` in a second terminal and refresh. Generated files are ignored by Git;
edit Markdown and source assets, not `_site/`.

```bash
npm run test:syntax
npm run test:blog
npm test
```

If Chromium is missing, run `npx playwright install chromium`. Tests render synthetic
Markdown only inside a temporary `.test-site/` (removed on teardown), exercise real
direct URLs and 404s, code copying and failure, mobile overflow, no-JS reading,
article chapter/code preservation, draft exclusion, malformed metadata and empty
states. The full suite also covers existing homepage/Spotify behavior with mocked
network requests; it makes no live paid API calls.

### GitHub Pages setup and deployment

This publishing workflow requires **GitHub Actions** as the Pages source. The
previous **Deploy from a branch**, `master`, `/` mode does not run the Node generator.
To configure or verify deployment:

1. In repository **Settings → Pages → Build and deployment → Source**, select
   **GitHub Actions**. Keep the custom domain **nishad.ai** and HTTPS settings unchanged.
2. Push or merge changes to `master`, or run **Build and publish Pages** from the
   Actions tab on `master`. Allow its `github-pages` environment deployment
   if repository protection rules require approval.
3. Confirm the workflow succeeds and check `/`, `/blog/`, the article permalink,
   and a nonexistent URL on `https://nishad.ai`.

`.github/workflows/pages.yml` installs locked dependencies with `npm ci` on Node 22,
checks syntax and unit tests, builds `_site/`, and uploads it to Pages. Pull requests
build but do not deploy; only `master` can deploy. The artifact includes `CNAME`,
`.nojekyll`, the existing homepage/Spotify public assets, generated blog and 404;
it excludes source Markdown, tests, development dependencies and Worker source.
There is **no DNS change**, backend, CMS or homepage framework migration.

### Publish a test post to Threads

The manual **Publish test post to Threads** workflow validates the publisher in
dry-run mode by default. To enable a real post:

1. Add `THREADS_USER_ID` and `THREADS_ACCESS_TOKEN` under
   **Settings → Secrets and variables → Actions**. Use a current token and never
   commit it to the repository.
2. Open **Actions → Publish test post to Threads → Run workflow**.
3. Edit the post text, enable **Publish to Threads**, and run the workflow.

The workflow calls `test_threads_post.py`, which creates a text container and
then publishes it through `graph.threads.net`. Leave **Publish to Threads**
disabled to verify the workflow without making an API request. An optional
public HTTPS image URL publishes an image container instead of a text-only one.

After authorizing the Threads app, exchange the temporary OAuth code and write
the returned credentials directly to GitHub Actions secrets:

```bash
python3 scripts/threads_oauth.py \
  --app-id YOUR_THREADS_APP_ID \
  --code YOUR_FRESH_AUTHORIZATION_CODE \
  --set-github-secrets Nishad94/Nishad94.github.io
```

The script securely prompts for the Threads app secret and does not print the
user access token when `--set-github-secrets` is used. Authorization codes are
short-lived and single-use; generate a new one if it has been shared.

The Pages workflow also performs a non-publishing Threads API health check at
minute 17 every three hours. It publishes only status, check time and API latency
to `/metrics/threads-status.json`; credentials, user IDs and post content never
enter the public snapshot. The homepage control room reads that snapshot and
shows the current pipeline state. A failed scheduled probe still deploys the
degraded status, then marks the Actions run failed for notification.

The small build uses pinned `markdown-it` and `highlight.js` only at build time.
It is preferable here to browser-side Markdown because articles are readable,
linkable and indexable in their initial HTML and drafts are absent from the artifact.
The homepage's existing files are copied without transformation. Adding a new
public root file in future also requires adding it to `scripts/build-site.mjs`'s
explicit copy list.

## Features

### Interactive terminal
A faux zsh at the bottom of the page. Type `help` for the full list. Highlights:

| command | does |
| --- | --- |
| `help` | list commands |
| `conspiracy` / `gmail` | print the Gmail Branching Hypothesis |
| `whoami`, `pwd`, `ls`, `date`, `echo` | basic shell-ish stuff |
| `cat <file>` | read `README.md`, `about.txt`, `branches.txt`, `status.txt` |
| `git status` / `git branch` / `git log` | inspect the "life" repo |
| `timeline`, `branches`, `recruiter`, `github` | jump around / open links |
| `linkedin` | no profile link is published; see [Privacy / anonymity](#privacy--anonymity) |
| `blog` | open the technical blog |
| `brief`, `summary` (`vc`, `founder`, `investor`, `--mode vc` aliases) | render a deterministic technical summary with no model latency |
| `projects`, `architecture`, `contact` | inspect technical receipts, the current system boundary, and the public GitHub issue tracker (the only contact channel) |
| `roulette`, `chaos`, `toffee`, `palette` | trigger the multiverse controls |
| `spotify [connect\|status\|disconnect]` | optional Spotify login, consent, status, or local disconnect |
| `vibe [short\|medium\|long]` | top items and optional music personality, genre guesses, Music MBTI, tarot, shuffle roast |
| `spotify connect timeline` | reconnect with optional recent-play scope |
| `vibe timeline`, `vibe compare` | recent-play mood guesses, or past-vs-now samples and narration |
| `clear` / `history` / Ctrl+L | terminal housekeeping |
| `forget` | clear the current tab's bounded AI conversation memory |
| ↑ / ↓ | command history |

Anything that isn't a known command is sent to the **AI** (see below).

### Multiverse controls
- **Builder Mode** — switch homepage copy to implementation evidence, highlight core milestones, and prefill the deterministic `brief` summary.
- **branch roulette** — generate a random alternate-timeline blurb.
- **chaos mode** — bump the visual entropy.
- **summon Toffee** — deploy the site's least-qualified SRE (a cat 🐈).
- **command palette** — `⌘K` / `Ctrl+K` fuzzy navigation.
- **proof-of-work architecture** — the homepage shows the real Qwen/llama.cpp, WebGPU, and Go/PostgreSQL boundaries before any AI request.

### Self-hosted AI with a browser-local fallback
Keyless terminal questions and structured music reports go first to **Qwen3-4B**,
hosted through a narrow authenticated HTTPS Worker/tunnel to llama.cpp on the
owner's Mac. llama.cpp and the Python gateway stay loopback-only; the gateway validates origins and
request sizes, rate-limits use, allows one generation at a time, and logs completion
status/timing/token counts but not prompts or output. If that host is unavailable,
the terminal lazy-loads **SmolLM2-360M-Instruct** through WebLLM and runs it entirely
inside the visitor's browser using WebGPU. Local fallback works best in current
Chrome/Edge on hardware with WebGPU.

Successful AI answers keep up to four recent user/assistant exchanges in memory
for follow-up questions within the current browser tab. This history is bounded
before each request, is not written to localStorage or the server, disappears
when the tab closes, and can be cleared immediately with `forget`.

Optional public-web enrichment is implemented behind `WEB_SEARCH_ENABLED` and
the Worker's private `EXA_API_KEY` secret. When enabled, the semantic router may
produce one bounded public search query. The terminal streams its local answer
first while the Worker calls Exa Lite, then sends sanitized excerpts back for a
separate cited addendum. The derived search query leaves the browser through
Cloudflare and is sent to Exa; browser cookies, gateway credentials, conversation
history and the complete ontology are not sent to Exa. Search remains disabled
when either configuration value is absent.

The launchd-managed llama.cpp process keeps Qwen loaded between requests. This
avoids per-request model startup; it does not eliminate prompt evaluation or
generation time. Availability still depends on memory, power, connectivity and
the Mac remaining awake. See the [Mac bootstrap and recovery runbook](inference/macos/README.md).

The AI's knowledge (Nishad's coarse career, projects, skills, lore, persona) lives in
**`ontology.js`** — a single, heavily-commented source of truth. It holds no email,
profile links, awards, school names or calendar dates by design. `buildSystemPrompt()`
assembles the complete reference prompt; `buildChatSystemPrompt()` produces the
latency-sensitive terminal summary used by Qwen, BYOK and browser fallback. Structured
Spotify reports keep their separate schema prompt. To change what the AI knows, edit
`ontology.js`, not `index.html`.

### AI-powered fun modes
Beyond free-form questions, the terminal has playful modes that steer the model:

| command | does |
| --- | --- |
| `interview` | an eccentric recruiter interviews Nishad using his real history |
| `branch <topic>` | invents a detailed **fictional** alternate-timeline story |
| `roast` | an affectionate roast of the career choices (documented facts only) |
| `hype` | over-the-top hype-man introduction |

### 🕹️ MULTIVERSE cheat code (bring-your-own-key)
A hidden GTA-style cheat upgrades the terminal to a hosted model:

1. Type **`MULTIVERSE`** in the terminal.
2. When prompted, paste your own **OpenAI API key** (`sk-...`).
3. The terminal switches to **`gpt-4o`** via the OpenAI API, streaming responses
   (prompt prefix becomes `nishad.ai✨>`).
4. Type **`lockdown`** (or `clearkey`) to wipe the key and return to self-hosted AI.

Self-hosted Qwen is the default on every page load. A remembered OpenAI key is activated only
after you explicitly type `MULTIVERSE` or `key` in that page session.

**Where your key lives:** only in your browser's `localStorage`. Requests go **directly**
from your browser to `api.openai.com` — the key is never sent to, or stored on, any server
(this is a static site; there is no server). The key is masked when you paste it.

### 💸 Live spend HUD
When hosted mode is active, a neon badge appears in the terminal's title bar:

- Shows a **running cost estimate** for this browser (e.g. `✨ multiverse · $0.0041`).
- A gradient bar fills toward a **soft session cap of $0.50** (mint → yellow → pink).
- After each reply, a `[usage] +N tok · $x · session $y / $0.50` line is printed.
- At the cap, further hosted queries are blocked until you `lockdown` or refresh.

**How it's computed:** the OpenAI stream is requested with
`stream_options.include_usage`, so the final chunk carries exact `prompt_tokens` /
`completion_tokens`. Cost = input × \$2.50/1M + output × \$10/1M (gpt-4o pricing).

**Caveats (read these):**
- It's an **estimate** based on returned token counts and current public prices.
- It only counts usage **from this browser/site** — not spend from anywhere else on the key.
- Client-side caps can be bypassed; the **real** safety net is an account-level budget
  limit in your OpenAI dashboard. Set one.

---

## Privacy & security

- The site is fully static; it has no application backend. Hosting providers receive normal HTTP requests.
- In BYOK mode, your API key stays in `localStorage` and is sent only to OpenAI.
- Spotify is opt-in. Its tokens use tab-scoped `sessionStorage`, not `localStorage`.
- Optional music reports require a separate per-request data/permission confirmation before metadata goes through the site Worker to Mac-hosted Qwen, or directly to OpenAI only in explicit BYOK mode. Nothing goes to AI automatically. See [Spotify privacy & data flow](spotify-privacy.html).
- Never commit API keys to this (public) repo.

## Privacy / anonymity

This site is built in public under a **first name only**. The repository and the
published site deliberately omit a surname, social-profile links, email addresses,
school and most employer names, exact dates and city-level locations; career facts
are kept coarse (durations and country). `npm run build` runs
`scripts/privacy-guard.mjs`, a hashed-token scan of `_site/` that fails the build if
the surname, LinkedIn profile links, or consumer/corporate email addresses reach
the published output. Contact is via the
[public GitHub issue tracker](https://github.com/Nishad94/Nishad94.github.io/issues).

## Spotify POC: setup and policy prerequisite

**Not a claim of Spotify compliance.** Spotify's current [Developer Policy](https://developer.spotify.com/policy)
III.13 prohibits Spotify content analysis/derived user metrics/profiling; III.14 prohibits ingesting Spotify
content into any AI model (including local models, not just training). The requested standalone-POC feature
port carries the same contractual/deployment risk. **Resolve Spotify permission before compliant live use
of the analysis/AI features or deployment.** User consent alone does not override the terms. Browser tests
use synthetic fixtures only and make no real Spotify/AI calls.

### Dashboard setup (manual; not performed by this implementation)

Use the Spotify app with public client ID `34437fd629a749d9bbef6634ae012833`.
No client secret belongs in this repository or the browser.

1. In [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), register the exact redirect:
   `https://nishad.ai/spotify-callback.html`.
2. For local development also register `http://127.0.0.1:8000/spotify-callback.html`.
   Use `127.0.0.1`, not `localhost`; keep login and callback in the same tab and origin.
   The former Express POC callback `/callback` is **not** this static callback.
3. The app owner must have Premium. Add permitted accounts under **Users Management** before testing.
   Current [quota-mode docs](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)
   specify up to **5 authenticated allowlisted users** in development mode. A successful OAuth login
   alone does not guarantee API access: an unallowlisted user can still receive 403.
   Check the dashboard for app-specific/legacy restrictions. This is not unrestricted public sign-in.
4. Serve this worktree with `python3 tests/serve.py 8000` and visit
   `http://127.0.0.1:8000/#music` in Chrome. The development server logs paths only, never OAuth query
   strings. No Node server/build is used by the deployed site; this is just a local static-file server.
5. Click **Connect Spotify**, then **Agree & continue to Spotify**, then approve Spotify consent.
   Return automatically to the music panel. Choose **Last 4 weeks**, **Last 6 months**, or **Last year**.
   No terminal typing is required; the `spotify` / `vibe` commands remain shortcuts.
6. Raw top items work without an AI key/WebGPU. The guided UI enables report choices
   only after connection, marks the selected period/report, then moves to the exact
   data preview and separate permission confirmation. Select **Generate AI report**
   to use Mac-hosted Qwen; generation can take around two minutes. Each regeneration
   needs another explicit confirmation and consumes local inference quota. If the
   site route is disabled, the separate BYOK control can use your own OpenAI key.
   The snark slider switches three already-generated roasts without additional calls.
7. **Enable recent-play access** adds `user-read-recently-played`; then choose **Mood timeline**.
   **Past vs now** compares long- and short-term top-artist samples.
8. **Disconnect Spotify** clears this tab's tokens, pending login, displayed data/reports and cancels
   in-flight Spotify/AI work. It does not clear your independent BYOK key (`lockdown` does).
   **Remove AI key** provides the same key-removal action without terminal typing.
   Revoke the account-level grant at [Spotify Apps](https://www.spotify.com/account/apps/);
   disconnect other open/copied tabs separately. Already-sent AI prompts cannot be recalled.

### Behavior and limitations

- PKCE S256 uses Web Crypto, a 64-byte random verifier and 32-byte random state. Pending attempts expire
  after 10 minutes and are consumed once on callback, including denial/mismatch. The callback scrubs
  its query before loading its module, sends no referrer, and returns a nonsecret range hash only.
  The original callback request still necessarily reaches the static host with code/state in its URL.
- Tokens stay in `sessionStorage` to survive reload; browser session restoration/duplicated tabs may
  preserve them. Access expiry triggers one refresh on demand, honoring refresh-token rotation.
  There is no polling, automatic error retry, audio-features probe, or artist-enrichment request.
  A 429 cooldown honors `Retry-After` (60 seconds if absent/unreadable) across reload/disconnect in that
  tab; it contains no user data. Other errors have actionable messages.
- Only `user-top-read` is requested by default. The timeline alone asks for the additional recent-play
  scope. Top endpoints request up to 50 items, showing at most 20 per list with Spotify attribution/links.
  Timeline inference uses up to 20 recent plays; this is not a complete listening history.
- `short` is approximately 4 weeks, `medium` 6 months, `long` approximately one year including new data,
  **not all-time**. Comparison ranges overlap; sample absence is not proof of stopped listening.
- [February 2026 endpoint changes](https://developer.spotify.com/documentation/web-api/references/changes/february-2026)
  retain top items/recent plays but remove several endpoints and popularity fields for development apps.
  Missing genres/audio features/popularity are not treated as real measurements. AI genres are clearly
  guesses; MBTI axes, tarot, basic-vs-niche scores, and personality are fictional entertainment, not real
  psychology. Timeline guesses describe song vibes, not a listener's actual mood.
- AI reports default to Mac-hosted **Qwen3-4B** through the public Worker. The Worker
  converts completed report streams to one JSON envelope while terminal chat remains
  SSE; interrupted, malformed, timed-out, busy, length-terminated, or cancelled work
  never becomes a successful report. Explicit BYOK remains direct-browser gpt-4o,
  sharing the pricing ledger/HUD and $0.50 soft cap. No owner key, server secret,
  Spotify token, ID, or play timestamp is inserted into either prompt.
- The 360M browser model's 2,048-token context is not adequate for reliable full
  structured reports, so music reports never silently fall back to it or invent output.
- Production redirect registration and the owner's real Spotify eligibility remain
  owner-browser checks. Automated release acceptance uses invented Spotify fixtures,
  the real Worker/Qwen route, Firefox rendering, and the complete interactive HTML readout.

### Verification

The site remains dependency-free at runtime. Node dependencies support the **blog build and tests**:

```bash
npm ci
npx playwright install chromium
npm run test:syntax
npm test
```

Playwright serves a separate loopback test port, blocks external requests except explicitly mocked
endpoints, and uses synthetic Spotify/OpenAI fixtures. It covers PKCE/callback errors, token refresh,
Spotify API errors/cooldown, safe metadata rendering, optional scopes, AI consent/output failures/cost,
the full report controls, and existing terminal/local-failure/BYOK/palette behavior. No live credentials
or paid requests are needed.

The unmodified white Spotify logo in `assets/spotify-logo-white.svg` is from Spotify's official
[2024 full-logo asset pack](https://developer.spotify.com/images/guidelines/design/2024-spotify-full-logo.zip),
used under its [branding guidelines](https://developer.spotify.com/documentation/design).

## For contributors & AI agents

See **`AGENTS.md`** for a full guide: file map, how the two AI backends work, how to
update the ontology, the spend-HUD internals, and the deploy flow.

## Run locally

```bash
git clone https://github.com/Nishad94/Nishad94.github.io.git
cd Nishad94.github.io
npm ci
npm run preview             # → http://127.0.0.1:8000
```

Serve over `http://` (not `file://`) so the `ontology.js` ES-module import resolves.
WebGPU features need a Chromium-based browser with WebGPU enabled.

### Staging, production and parallel work

**Push to staging** means make and verify local changes on loopback only.
**Push to prod** means publish the requested code to `origin/master`, which
deploys to **https://nishad.ai**. Verify the matching Pages run and served
revision. Neither is permission to spend money or create infrastructure.

The project extension `.github/extensions/studio-parallel/` suggests disjoint
work areas on prompt submission. In Copilot CLI, use `studio_parallel_plan`
to inspect a split or explicitly request the `studio-parallel` workflow with
`{ "prompt": "Improve subway gameplay and camera controls" }` to run agents.
Explicit dependencies, overlapping work and release decisions stay with the
coordinator. The hook never runs shell text, creates busywork or deploys.
`npm run check:staging` runs syntax and focused tests concurrently using
available logical CPUs; use `npm test` for full coverage.

### Game AI Studio

The public [catalog](https://nishad.ai/studio/) and [release history](https://nishad.ai/studio/?tab=history)
contain no private runtime feed. A production check samples the served build
every 20 seconds while the page is open; **Checked** is not a new deployment.
The production filter shows successful Pages pushes from the build's GitHub
history plus the current published push. Historical timestamps use workflow
completion; the current artifact uses its build time. Static builds do not
record samples while nobody is looking.

For owner access, use an interactive PowerShell terminal with `gh` authenticated
to github.com. Pin the expected numeric owner ID outside the repository, not the
identity of whoever happens to run the server. For this site:

```powershell
$env:STUDIO_OWNER_ID = gh api --hostname github.com repos/Nishad94/Nishad94.github.io --jq '.owner.id'
node .\scripts\studio-server.mjs --copilot --port 8787
```

Open [local Studio](http://127.0.0.1:8787/studio/), click **Continue with
GitHub CLI**, match the browser code and approve with **Y** in that terminal.
No password, personality model or typing biometrics. An optional note just
selects a view. Access relies on control of this machine's terminal and its
GitHub CLI account. Use a trusted OS profile. Sessions expire after 30 minutes,
on lock, or on server restart. Do not expose this server over a tunnel.
Open `/fogsplit/` on the same origin for live Sentinel telemetry.

Optional `--run-dir`, `--plan-file` and `--plan-status` point at private
artifacts. Studio records 20-second local observations to daily JSONL files
and shows six days in 15-minute groups. Older daily files expire on rollover.
The timeline supports 30 min, 1/2/4/12 hours and 6 days, automatically loading
older groups as you scroll. Expand a commit for its files and change counts.
The owner can request Copilot summaries per group or window. These send
commit subjects, notes and paths to GitHub; usage applies.

`--copilot` requires a signed-in CLI with `--sandbox` and JSON streaming.
In Agent Hub select **GitHub Copilot**. Each turn runs in a disposable OS temp
directory with no model tools, not in this checkout. Copilot receives the
selected role, question, recent thread and any explicitly included context;
no automatic provider fallback. Up to ten completed exchanges per agent,
custom roles and history are stored outside Pages under `%LOCALAPPDATA%\.nishad-studio`
(home directory fallback). These are plaintext files under your OS account.
Use Clear Thread to remove a conversation. Restart the server after a reboot;
an interrupted request is not automatically rerun.

### FOGSPLIT: worlds, party, Q train and remote play

FOGSPLIT (`/fogsplit/`) includes four 3D worlds: **San Francisco** (default, with
the Golden Gate Bridge interior), **New York City** (rainy skyline + weekday Q
subway), **Stadium Arena** (in `⋯ More`), and **Pune** (`/fogsplit/#map=pune`,
with the Shaniwar Wada interior and AI street locals).

**San Francisco:** Open **SF Story** to meet Lark at the Ferry Building and
investigate *The Missing Fog*. Follow up with locals whose routines shift
throughout the game day, and check their rumours at Sutro Baths, Billionaires'
Row in Pacific Heights, and Coit Tower. The new scenes are artistic
approximations, not surveys of the real sites. Quests, friendship, evidence,
keepsakes, and XP are saved in this browser and work offline once the game is
loaded. Optional AI chat sends a message only when you select **Send** and
cannot change story progress.

Open **City Phone** for the offline-first Breakwater economy. Wallet shows city
credits and receipts, Quests links to the story and daily dispatch challenge,
and Map points to neighborhood storefronts. Shops lets you inspect, haggle,
buy, sell, and swap. Messages contains scam-awareness reports and startup
due diligence. Garage covers vehicles, parking, rental deposits, and cosmetics.
The Market trades only fictional assets in virtual credits, with no real
money or cash-out. News explains quote moves, uses the public GDELT-based feed
when available, and falls back to fictional stories when the feed is offline
or players turn real-world news off. Progress stays in this browser.

Open **Field Journal → Fogdex & city games** to scout habitats and befriend
companions. Creature sightings depend on the district, time, weather, or street
oddities you have logged. After finishing *The Missing Fog*, take an active
companion to Lark for the Ferry Signal Badge and a clue at Twin Peaks. The same
menu offers Presidio golf, a timed waterfront ride, daily field surveys
(midnight UTC), and simplified transit stops. Your scrapbook keeps sightings,
companions, badge, and personal bests on this browser.
Golf and waterfront ride rewards also appear in the City Phone Wallet.

Slide one finger to explore and pinch to zoom. Tap to slice. **Room · Save**
opens party chat when a ping is sent or received. Rooms are shared by ID, not
private; use no sensitive information. Messages are limited to 100 characters
and removed from the room feed on access after five minutes or as the latest
120 events roll over. Device labels are approximate platform nicknames, not
proof of identity. Local-only mode reaches the same browser profile.

NYC models selected stops on the [weekday Q](https://www.mta.info/maps/subway-line-maps/q-line).
People and agents queue in order at a fixed **3 FOG** sandbox fare. Play the
conductor and rhythm challenges aboard. Chat with fictional riders to influence
their event sponsorship and stock decisions. The queue and train are never sold.

**Pune** (`Pune` city pill, or `/fogsplit/#map=pune`) is built from
open data: OpenStreetMap streets, bridges, rivers, parks and the Pune Metro
viaduct (ODbL 1.0), SRTM/AWS Terrarium terrain, and real Copernicus Sentinel-2
L2A imagery (14 Nov 2025) under the city and across the Sahyadri frontier
(Mulshi, Pawna, Bhimashankar, Junnar). Building heights without level tags are
computed via documented heuristics (`Derived from open data`), while landmark
models, the 1732 Shaniwar Wada reconstruction, crowd and clutter are labelled
`Artistic approximation`. Open the in-game **Data Credits & Fidelity Legend**
modal from **? Guide → Data Credits & Licenses**, **⋯ More → Data Credits**, or
the `Ctrl/⌘+K` command palette — it renders `fogsplit/pune/credits.js`
(`PUNE_CREDITS` and `FIDELITY_LABELS`) verbatim (reused CC0 3D models are also
documented in `sev1/ASSETS-LICENSE.md`). A byte-weighted loading bar shows an
ETA range, or "estimating" when it cannot know. Press **P** for People mode:
tap anyone to talk to them. Everyone on the street is a fictional character
played by AI; "Nishad (AI persona)" answers only from public site facts and
Toffee is the cat. Rebuild the data with `node scripts/pune/dem.mjs`,
`osm-bake.mjs`, `imagery.mjs`, `bake-sim.mjs` and `make-manifest.mjs`. Quality
tiers adapt to the device and can be forced with `#pune=low|medium|high`.

**Remote Play** streams a separate browser running FOGSPLIT on a GPU host.
It does not install Unreal or require a local GPU capable of WebGL. The JSON
MCP preview is illustrative only. To enable real AWS WorkSpaces Applications
(AppStream) sessions, the operator must first prepare a dedicated Windows
image with Edge and publish `scripts\launch-fogsplit.ps1` as application
`FOGSPLIT`. Restrict the image to the game, enable graphics acceleration,
allow HTTPS game assets, and configure the stack to [embed on nishad.ai](https://docs.aws.amazon.com/appstream2/latest/developerguide/embed-streaming-sessions.html).
Pages CI verifies the official AWS Embed Kit and includes its notices.
Third-party cookie restrictions may require an AWS custom domain setup.

Use a dedicated application-only, one-seat `ON_DEMAND` graphics fleet with
session/idle/disconnect limits of at most 60/15/5 minutes. Configure AWS CLI v2
locally for `DescribeFleets` and `CreateStreamingURL` only. Set private
`STUDIO_GPU_REGION`, `STUDIO_GPU_STACK`, `STUDIO_GPU_FLEET`,
`STUDIO_GPU_HOURLY_USD`, `STUDIO_GPU_IDLE_USD`, and `STUDIO_GPU_FEES_USD`
using verified operator rates, then add `--gpu` to the owner command.
In Sentinel → GPU, review the map/seed request and estimate, approve, and
activate the fleet **in AWS**. Estimates are not hard billing limits; idle
capacity can incur charges. Check readiness, issue a one-use approval's
two-minute link, and share it privately. Paste it into
[Remote Play](https://nishad.ai/fogsplit/?stream=1). Stop the fleet in AWS.
No agent, player, token bid or generated manifest can start a VM or pay Stripe.

## Deploy

After the one-time **GitHub Actions** Pages setup above, push to `master`; the Pages
workflow builds `_site/` and publishes it at `https://nishad.ai`. Serving the repository
root directly still works for homepage-only development, but will not generate the blog.

---

*main is protected · force push disabled · built with HTML/CSS/JS and questionable 5 AM lore.*
## Self-hosted AI Worker adapter

`worker/ai-proxy.js` is the active public adapter. It forwards only allowed-origin
requests to the current Mac tunnel. Explicit terminal chat remains SSE. Omitted-mode
structured reports are buffered only until a genuine terminal event and returned as
`{content, finish_reason}` JSON; completion is never fabricated.

Deploy while preserving the live tunnel variable and unrelated secret bindings:

```bash
cd worker
npx wrangler deploy --keep-vars
```

The Mac bridge supervisor deploys the installed `worker.js` again whenever its
ephemeral tunnel changes, so release synchronization must update both repository
and installed copies. On loopback, `localStorage.nishad_ai_proxy = 'off'` forces
BYOK/browser-local mode; a temporary HTTP(S) URL can select a mock gateway.

## Layout

The primary navigation links to Blog (`/blog/`) alongside Home, Story, Lore,
Music, Work, Activity, Terminal and the runtime-added Control room. Activity is
a hash-routed view combining build-time public Git history with five-minute-cached
Insights headline totals (views and visitors). Blog uses normal page
navigation, not the hash router, and keeps its text label visible at every
breakpoint. The mobile bottom bar includes all destinations. Existing `#section`
links, Builder Mode, the daily branch and visit streak still work.
