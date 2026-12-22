# Codegeist 2026 submission draft: Audit Readiness Assistant

Drafted 18 Dec 2026, updated after the build. Lines still marked [check] need the deployed app, the video or the contest rules. Fix them before you press Submit, so the entry only claims what the video shows.

## Devpost form, ready to paste

Save the form as a draft as you go. Don't press **Submit** until the video link and installation link are in. Entries close **Wed 23 Dec, 1:30 AM IST**.

**Project name**
Audit Readiness Assistant

**Elevator pitch** (Devpost limits this to 200 characters; this is 171)
Find SOC 2 and ISO 27001 evidence gaps in Jira and Confluence before your auditor does, with a rule-based check, a Rovo agent that explains each gap, and an evidence page.

**About the project** (paste into the story box; it accepts Markdown)

## Inspiration
Every growing company that sells to bigger customers ends up facing a SOC 2 or ISO 27001 audit. The evidence auditors ask for is already in Jira tickets and Confluence pages: access reviews, change approvals, incident postmortems, backup restore tests. But nobody can see which controls are covered until the auditor asks, and by then it's too late to fix the gaps.

## What it does
- **Checks 10 common audit controls** against Jira tickets and Confluence pages with clear rules. Was the access review done this quarter? Does every production change have an approver and a test? Does every Sev1 or Sev2 incident have a postmortem within 10 days? Are critical vulnerabilities fixed on time? Has every vendor in the register been reviewed?
- **Shows each control as Pass, Partial or Gap** on an "Audit readiness" page in Jira, with links to the tickets and pages behind it.
- **A Rovo agent you can ask in plain words**: "Are we ready for SOC 2?", "Why is CM-01 failing?" It answers with the exact tickets and pages behind each gap, and how to fix it.
- **Builds an evidence index page** in Confluence: one row per control, with its SOC 2 and ISO 27001:2022 references, status, evidence links and gap notes.
- **Works outside Rovo too**: the same three actions are MCP tools, so MCP clients such as Claude or Cursor can run the check.
- **Works on any project**: pick your own Jira project and Confluence space, or start with the built-in sample data.

## How we built it
- A Forge app with a `rovo:agent` module and three Rovo actions: `list-control-status`, `explain-gap` and `draft-evidence-page`.
- A `rovo:mcp` module that exposes the same actions as MCP tools.
- The gap check is plain code, not a prompt. It searches Jira with JQL and Confluence with CQL by label, reads each item's evidence date, and applies each control's rule from a control catalogue (`controls.json`). The agent is instructed to report only what the check returns.
- A Jira global page built with UI Kit, and the evidence page written through the Confluence v2 API.
- 46 unit tests run the rules on the sample data and expect 5 passes and 5 gaps.
- The app makes no calls outside Atlassian: it only uses the Jira and Confluence APIs on the site it's installed on.

## Challenges we ran into
Jira and Confluence don't let you backdate tickets or pages, so the sample data carries its evidence dates in due dates and "Review date:" lines, and the rules read those first. Confluence also returns fewer search results per page when page bodies are included; the tests caught that, and the search now follows Confluence's "next" links.

## Accomplishments that we're proud of
- The status comes from plain rules, not a model, so the same data always gives the same answer, and every Pass or Gap links to the ticket or page behind it.
- One set of three actions serves the Rovo agent, MCP clients and the Jira page, so all three always agree.
- The gaps are the kind auditors actually flag: a hotfix shipped during an incident with no approver, a Sev1 with no postmortem, a vendor that was never reviewed.
- 46 tests cover every rule on the sample data, the agent's actions against a fake Jira and Confluence, and the manifest's wiring.
- You can try it straight after installing: built-in sample data, with no project, token or script to set up.

## What we learned
- On Forge, the same action can be a Rovo agent tool and an MCP tool. Outside Rovo, though, the tool description is all a client sees, so it has to name the controls and say when it writes data.
- Separating the checking from the explaining makes an agent easier to trust: the rules decide the status, and the agent explains it and points to the evidence.
- The app reads as itself, so anyone who can use the agent sees the results. For a real company, you'd keep the compliance project and space open to the same people, or switch to reading as the user.

## What's next for Audit Readiness Assistant
More controls, a control catalogue each company can edit, reminders before evidence goes stale, and a Marketplace listing.

**Built with** (tags)
forge, rovo, mcp, jira, confluence, ui-kit, javascript, node.js

**Try it out / links**
- Installation link: [check: from the Forge developer console after deploying]
- Code: [check: the repo is private; make it public or attach a zip if judges need seed.py]

**Video demo link**
[check: YouTube link, public, under 5 minutes]

## Name and tagline
**Audit Readiness Assistant**: find your SOC 2 and ISO 27001 evidence gaps in Jira and Confluence before your auditor does.

## Category and bonus
- Category: Apps for Business Teams (or Apps for Software Teams) [check which fits better on the form]
- Bonus prize: Best Agents (uses the `rovo:agent` module)
- Bonus prize: the MCP prize (uses the `rovo:mcp` module) [check: the prize's exact name, and whether one entry can go for both bonus prizes]

## Description

### The problem
Every growing company that sells to bigger customers ends up facing a SOC 2 or ISO 27001 audit. The evidence auditors ask for (access reviews, change approvals, incident postmortems, backup restore tests) already lives in Jira tickets and Confluence pages, but nobody can see which controls are covered until the auditor asks. Teams spend weeks chasing screenshots and finding gaps too late to fix them.

### What it does
- **Checks 10 common audit controls** against your Jira tickets and Confluence pages, using clear rules: was the access review done this quarter, does every production change have an approver and a test, does every Sev1 incident have a postmortem, are critical vulnerabilities fixed on time.
- **Shows a traffic-light status** for each control on an "Audit readiness" page in Jira, with links to the tickets and pages that prove it.
- **Rovo agent you can ask in plain words**: "Are we ready for SOC 2?", "Why is change management failing?", "What do I need to fix this week?" It answers with the exact tickets behind each gap.
- **Builds an evidence index page** in Confluence: one row per control, with its SOC 2 and ISO 27001:2022 references, status, and evidence links, ready to hand to an auditor.

### How it's built
- Forge app with a `rovo:agent` module and Rovo actions for listing control status, explaining a gap and drafting the evidence page: `list-control-status`, `explain-gap` and `draft-evidence-page`.
- A `rovo:mcp` module, "Audit Readiness", that exposes the same three actions as MCP tools, so MCP clients outside Rovo can run the check through Atlassian's MCP server.
- The gap check is deterministic code, not a prompt: it queries Jira with JQL and Confluence with CQL by label, reads evidence dates, and applies each control's rule from a control catalogue. The agent is instructed to report only what the check returns.
- Runs on Forge and makes no calls outside Atlassian: it only uses the Jira and Confluence APIs on the site it's installed on.

### What's next
More controls, custom control catalogues per company, reminders before evidence goes stale, and a Marketplace listing.

### Built with
Forge, Rovo (`rovo:agent`, `rovo:mcp`), UI Kit, Jira REST API, Confluence REST API, JavaScript (Node.js).

## Instructions for judges
1. Open the installation link and install the app on your test site, for **both Jira and Confluence**.
2. In Jira, open **Apps → Audit readiness** and click **Try with sample data**. No project, API token or script is needed.
3. Expected: 5 controls pass and 5 show gaps (access review overdue, a prod hotfix with no approver, a Sev1 with no postmortem, a critical CVE past its fix-by date, a vendor with no review).
4. Click **Create a sample evidence page**, choose any Confluence space and open the new page.
5. Open Rovo chat, pick **Audit Readiness Assistant**, and ask "Show me an example with sample data", then "Why is CM-01 failing?"
6. Optional: click **Check my own project** to run it on your own Jira project and Confluence space.
Note: Rovo needs to be enabled on the test site.

## Video script (target 3 to 4 minutes, public on YouTube, no copyrighted music)
| Time | Show | Say |
|---|---|---|
| 0:00 to 0:25 | Title card, then a messy Jira board | "Audits eat weeks because nobody knows which controls have evidence until the auditor asks." |
| 0:25 to 0:50 | Sample Jira project and Confluence space | "This is a made-up company. Its evidence is already here, scattered across tickets and pages." |
| 0:50 to 1:40 | Rovo chat: "Are we ready for SOC 2?" | "The agent runs a rule-based check on 10 controls: 5 pass, 5 have gaps, each with the ticket behind it." |
| 1:40 to 2:30 | "Why is change management failing?" then open the hotfix ticket | "A hotfix went to production during an incident with no approver and no test. Exactly what an auditor flags." |
| 2:30 to 3:10 | "Create the evidence page", then open it | "One page per audit: every control, its SOC 2 and ISO references, status and evidence links." |
| 3:10 to 3:40 | Jira "Audit readiness" page, then architecture slide | "Built on Forge: rule-based checks, Rovo to explain them, and the same tools over MCP. No calls outside Atlassian." |
| 3:40 to 4:00 | Closing card | "Find your gaps before your auditor does." |
