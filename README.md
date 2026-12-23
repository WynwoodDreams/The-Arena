# The Arena · Miami Super Intelligence

The root dashboard is a read-only view of the Hermes pilot. Enter the existing Arena access key to read reports. The page recognizes the keys used by both previous screens and saves the working key in this browser. **Lock Arena** clears that key and the displayed history.

1. **The stage** opens the page. Hermes stands behind his own floor, and the line under the title says how many of today's five checks have reported, what is next, and how many findings need a person. See *Hermes' floor* below.
2. **Run Record** answers whether Hermes ran his scheduled checks. Its columns continue the stations on the floor: the 6 AM infrastructure check, 9 AM website check, noon code checks, 3 PM improvement proposal and 6 PM daily report, all America/New_York. Today is the row directly under the floor; the table holds the six days before it. Each cell shows what that report found. A run on time shares its column's time, so a cell names a time only when the run was early or late. A report more than 15 minutes after its scheduled time is marked late. A slot with no report is hatched and marked **No report**. A report from before the scheduled time, such as a manual run, never stands in for the scheduled one; the slot stays **No report** and notes the early run. A slot older than the oldest loaded report stays blank, because nothing is known about it. The heading totals the runs reported, missed and late over seven days, today included. The times are configured in pilot.js and do not query or control the scheduler, so a run counts only when its report reached the Arena. Select a cell to read that report, or a column heading for the job.
3. **Needs Attention** surfaces failures, missing checks, and proposals. Findings that say the same thing about several projects are grouped into one row listing the projects; the count still shows every finding. Selecting a finding opens its source. A review records only an ID, decision and timestamp in this browser. It never approves a deployment, runs a job or sends an instruction to Hermes.
4. **Today’s Brief** separates the latest daily report into sections and dates an older brief. **Raw log** shows the original record.
5. **Activity Log** searches and filters loaded history across all reporting agents. Select a row to read or copy JSON. Load older history in batches of 200. The dashboard uses the loaded records, newest first.

On wide screens Needs Attention sits beside Today’s Brief; on smaller screens they stack, and the Run Record shrinks to one mark per run.

### Meter

Open /#meter after unlocking. Arena reports groups the token counts from loaded Hermes reports by model. Load older history to include more reports. Hermes snapshot displays cumulative session counts, input and output tokens, and supported configured limits. Each wave is one model. Select a wave or its model button for details.

Import snapshot accepts the output of meter.snapshot() or JSON from the Hostinger collector. Preview and save to share the latest snapshot with other Arena key holders. Locking clears the preview. A reporter can send the same JSON directly to POST /api/activity/meter with the existing x-arena-key header. Each models entry contains the model name, session count, input tokens and output tokens in order. Settings are optional. GET on the same authenticated route returns the latest snapshot and its receipt time. The dashboard refreshes this on normal report polls. The reserved arena-meter-v1 records are excluded from job history. Counts from the two sources overlap and are displayed independently.

### Hermes' floor

Three extra Hermes checks come from `hermes/miasi-watch.py`: **Data freshness** (7 AM), **Grant deadlines** (8 AM) and **Build status** (1 PM), all America/New_York. They use no AI model. Their findings appear in Needs Attention and Activity, but they have no station or Run Record column.

Three writing tasks come from `hermes/miasi-agent.py`: **Morning brief** (daily), **Weekly story** and **Build in public** (weekly). Each gathers its facts in Python, has the Hermes model write from them, and reports the text with the run's real tokens, cost and model, so the meter shows what each one costs. Their prose is never read for findings.

The five scheduled checks are exactly three hours apart, so the floor is also a timeline: 200 units of floor are three hours. The rail along its top fills to the current Miami time. A station is lit only when today's report has arrived, and what it displays is that report: one rack unit, browser window, line of code or printed line per result, in the color of its finding.

Hermes stands at the station that reported last. A replay walks him to a station, the visor in the photograph projects the actual report line by line, and the finished page drops into that day's slot in the record. A newly received pilot report replays by itself. Select a station, **Replay**, **Replay today** (every report so far, in order) or **Replay station** in an activity record to watch again; selecting another station redirects him from where he is, and **Skip** goes straight to the result. Each replay is an illustration. The reporter sends results after execution, so the animation cannot establish that a job is still running. With no record, a station plays an explicitly labeled preview. The link /#preview-code plays the Code station without a key. No preview or replay triggers a job. Reduced motion disables automatic playback, and choosing a station shows its result at once.

`workspace-art.js` draws the floor and `workspace.js` moves it; every duration is in the `T` table at the top of `workspace.js`. `assets/lights-1.webp` to `lights-3.webp` are the server lights lifted from `assets/hermes.webp`, laid back over it so the racks twinkle. They and the visor line are registered to that photograph, so regenerate them if it is ever replaced.

The page reads /api/activity/list on unlock and roughly once a minute while visible. For the first two minutes after each scheduled time, it checks about every ten seconds until that report arrives. The clock alone never triggers a replay. Nothing here changes the report writer, database or Hostinger schedule. Findings interpret Hermes status and task text, including double pipes between sections and single pipes between checks. A reported gap is not an outage. An unknown result is never counted as passed. The authenticated ingestion and list routes require ARENA_ACCESS_KEY, MIASI_SUPABASE_URL and MIASI_SUPABASE_SECRET_KEY on the server.

**Infrastructure** opens the project registry, manual availability checks, workflows and links to the original tools. Open /tools.html for the operations room, including saved reports, decisions, workflow controls and project analytics. Its six stations are tool categories. Only Hermes is shown as a pilot agent. The following notes describe that separate room.

## Operations room

Six stations: Chief (Christian's decisions), Scout (research), Flow (automations), Pulse (social media), Forge (coding and builds), and Monitor (website availability).

## Current connections

- Scout calls the existing server-side `/api/scout/run` n8n integration. `Started` means n8n accepted the request; final workflow results are not synchronized yet.
- Monitor checks BuildersBench, Opportunity Board, Arrest Intelligence, EM Riders, MDPD Dashboard, and Miami Environmental Intel automatically on opening and on refresh. These are homepage availability checks, not internal application, login, database, or GPS checks.
- Flow starts Grant Radar through `/api/flow/run`. Its immediate response is shown as **Started**; final results are not synchronized. Pulse is labeled **Not connected**. Forge reads public GitHub data for each linked repository through `/api/projects/status`: the last five commits, their line counts, and the Vercel status on the latest commit. The **Forge · Project Command** panel groups projects into Deployed, Pending, Failed, Unverified, and No repository lanes, lists one row per project, and sums lines changed across the counted commits. Line counts need one GitHub request per commit, so only two commits per repository are counted unless `GITHUB_TOKEN` is set on Vercel; then all five are. Counts cover those recent commits only, never whole repositories. No simulated runs, costs, successes, or task counts are displayed.

## Chief inbox and history

Website errors and workflow follow-ups create review items. Repeated unresolved website issues are merged; a successful subsequent health check resolves the corresponding issue. Manual approval requests can be added using **Add decision**. Approve, Request changes, Reject, and Mark reviewed record local decisions only; they do not publish, deploy, or execute external jobs.

Run history (latest 100), activity (latest 30), and latest results are saved using browser localStorage. Interrupted workflow requests are shown as Unknown and should be checked in n8n before retrying.

Decisions (latest 200) are also pushed to a shared Supabase table through `/api/decisions/sync` so every device sees the same inbox and the skill-improvement loop can read them. **Request changes** and **Reject** ask for a one-line reason; that note is the signal the loop learns from. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on Vercel and run `supabase/migrations/0002_arena_decisions.sql`; until then the inbox says it is saved in this browser only. The service role key never reaches the browser, and the table has no browser-facing policies. A decision Chief already settled on one device is never reopened by a stale copy from another.

## Skill loops

Each station's behavior is written down in `.claude/skills/<station>/SKILL.md`: what a good result looks like, what reaches Chief, and what stays quiet. Monitor and Scout have one now. This is the inner loop: the file governs the work.

`.claude/skills/improve-skills/SKILL.md` is the outer loop. On a schedule, or when asked, a Claude Code session runs `node scripts/export-decisions.js --days 7` against the shared decisions, finds the station Chief pushed back on most, and opens one small pull request that changes that station's skill file, quoting the notes that motivated it. It proposes; Chief merges. It never edits endpoints or registries, and it never merges or pushes to the default branch.

## Vercel configuration

Serve `index.html` and the `api/` serverless endpoints. Set `N8N_SCOUT_WEBHOOK_URL` to the published n8n production webhook; optional Header Auth uses `N8N_SCOUT_AUTH_HEADER_NAME` and `N8N_SCOUT_AUTH_HEADER_VALUE`. Redeploy after environment changes. The webhook URL stays server-side.

Opening the operations room only runs the read-only website check. Scout and Grant Radar require their Run buttons.

## Endpoint protection

All three endpoints (`lib/guard.js`) accept POST only from the Arena page itself: the request's `Origin` must match the site host, so other sites and plain command-line calls get 403. Monitor results are also reused for two minutes per server instance, so repeated page opens do not re-check every site.

Scout, Grant Radar, and decision sync can start paid work or write shared data, so they take one more step. Set `ARENA_ACCESS_KEY` on Vercel to any long random string. The first time a station is run, the page asks for that key once and keeps it in that browser. Without the variable, only the origin check applies. `vercel.json` also sets security headers (Content Security Policy, no framing, no sniffing).

## Checks

```
npm test
```

runs the endpoint tests with a mocked n8n and a mocked web, so nothing is called for real.

## Portfolio board

`/board` is a separate, public-facing project board for interviews and presentations. See `board/README.md`.

## Next integration layer

A shared authenticated database and callback/status endpoints are needed for n8n and other tools to send results and approval requests while the Arena is closed, synchronize devices, and resume external work after approval. That layer is not implemented in this version.

## Operations-room layout

The room opens with Chief's inbox closed. The pulsing **Chief inbox** button and Chief station open a modal side drawer with the existing decisions and history. Clicking another station's card, label, or robot opens its work columns. Monitor columns group healthy, issue, offline, and unknown results; other stations show recorded requests, reviews, and decision history. No work is fabricated for unconnected stations.

`arena-room.js` and `arena-room.css` bring the room to life on a stage that matches the cropped background, so every position is an image percentage at any screen size. The window shows Miami at night: Brickell towers, Miami Tower's color-cycling crown, the bay, a causeway with moving lights, and palms. Only each robot's head and shoulders move, so desks stay still. Idle robots look around; working robots scan their screens faster while screens flicker and data bits rise; unconnected or failed stations doze. While Scout, Flow, Forge, or Monitor is running, a small courier wearing that robot's face carries a packet to Chief's desk and back, and Chief nods. Motion follows the real station state only. The floor panel is narrower on desktop, giving the inspector more room. Scout's Started state still means accepted by n8n, not verified completion. Reduced-motion preferences disable animations.

## Shared project registry

Edit `connections.js` to add public website names, repository links, and live URLs once. Monitor's server endpoint and the browser use this same list; counts are derived from its length. Forge lists entries with repository links as project shortcuts, without claiming live build progress. Secrets and workflow webhooks must remain server-side.

## Workflows

`workflows.js` is the shared registry of n8n workflows, used by the Flow station and the `/api/flow/run` endpoint. Four are registered:

- **Grant Radar** and **Agent Ideas** start from Flow. Each has a Webhook trigger in n8n (POST, Respond Immediately) at `/webhook/agent-arena-grant-radar` and `/webhook/agent-arena-agent-ideas` on the same n8n host as Scout, so no extra variable is needed. `N8N_AGENT_IDEAS_WEBHOOK_URL` and the matching `_AUTH_HEADER_NAME` / `_AUTH_HEADER_VALUE` variables override that, as the Grant Radar ones do.
- **(Jev gate) AI Jobs Monitor** starts from Flow at `/webhook/agent-arena-jev-gate-ai-jobs-monitor` on the Scout host (n8n workflow `IzqCVxf9pis8m69R`). `N8N_JEV_GATE_AI_JOBS_MONITOR_WEBHOOK_URL` and its `_AUTH_HEADER_NAME` / `_AUTH_HEADER_VALUE` variables override that. Add a Webhook trigger with that path to the workflow and publish it before running from the Arena.
- **AI Jobs Monitor** (Indeed v3 with Slack summaries) is what the Scout station runs through `N8N_SCOUT_WEBHOOK_URL`. Flow lists it and points to Scout.

To add a workflow: give it a Webhook trigger in n8n, add an entry with its path to `workflows.js`, and it appears in Flow with its own Run button. Hosts and credentials never go in that file.

## Grant Radar connection

The production webhook uses POST with Respond Immediately and must be published in n8n. Connect the Webhook trigger directly to Config; keep manual/schedule triggers separately connected to Config rather than routing them through Webhook.

The server supports `N8N_GRANT_RADAR_WEBHOOK_URL`. When omitted, it derives the fixed `/webhook/agent-arena-grant-radar` path on the existing `N8N_SCOUT_WEBHOOK_URL` origin. This reuses the currently configured n8n host without exposing either URL to the browser. Optional Header Auth uses `N8N_GRANT_RADAR_AUTH_HEADER_NAME` and `N8N_GRANT_RADAR_AUTH_HEADER_VALUE`; Scout credentials are not reused for Grant Radar.

Flow stores requests and Chief review items locally. HTTP acceptance does not prove the grant API calls completed. Scheduled runs and the paste-ready grant JSON are not sent back to the Arena until a callback/status integration is added.

## Scout saves and real mission results

Each website card also shows **Online now**: unique visitors Vercel Web Analytics saw on that site in the last 5 minutes, refreshed every minute while the page is open. The total across all sites appears in the Website Monitor header and on the operations wall. Vercel has no true presence feed, so this is the nearest verified figure; it reads — until `VERCEL_ANALYTICS_TOKEN` and `ARENA_ACCESS_KEY` are set.

Save to Scout lives in the Scout inspector and expanded card. Links, ideas and tags are searchable and stored only in this browser. Export JSON for a backup. No new service is required.

Completion tracking uses the existing n8n instance's public API. Set `N8N_API_KEY` and `ARENA_ACCESS_KEY` privately in this Vercel project's production environment and redeploy. Create the API key in n8n Settings; use execution read access where scopes are supported. Never put either secret in GitHub or frontend code.

Enable saving successful and failed production execution data in n8n workflow settings. Arena sends a unique `arenaRequestId` in the webhook body and matches that ID in saved execution data; workflows need no new response nodes. Runs submitted before this update cannot be matched. Polling examines the newest 100 saved executions, every 10 seconds while the page is visible. A missing/pruned execution remains Started; API errors do not imply a failed workflow.

The Arena shows only whether the run Completed or Failed and when it finished. Workflow output is not displayed; open n8n Executions to see the data a run produced.
