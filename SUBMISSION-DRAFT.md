# Codegeist 2026 submission draft: Audit Readiness Assistant

Drafted 18 Dec 2026, before the build. Update every line marked [check] once the app works, so the description only claims what the video shows.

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
- **Shows a traffic-light status** for each control, with links to the tickets and pages that prove it. [check: Jira page or Confluence macro]
- **Rovo agent you can ask in plain words**: "Are we ready for SOC 2?", "Why is change management failing?", "What do I need to fix this week?" It answers with the exact tickets behind each gap.
- **Builds an evidence index page** in Confluence: one row per control, with its SOC 2 and ISO 27001:2022 references, status, and evidence links, ready to hand to an auditor.

### How it's built
- Forge app with a `rovo:agent` module and Rovo actions for listing control status, explaining a gap and drafting the evidence page: `list-control-status`, `explain-gap` and `draft-evidence-page`.
- A `rovo:mcp` module, "Audit Readiness", that exposes the same three actions as MCP tools, so MCP clients outside Rovo can run the check through Atlassian's MCP server.
- The gap check is deterministic code, not a prompt: it queries Jira with JQL and Confluence with CQL by label, reads evidence dates, and applies each control's rule from a control catalogue. The agent explains results; it never invents them.
- Runs entirely inside Atlassian on Forge, so no data leaves the customer's site.

### What's next
More controls, custom control catalogues per company, reminders before evidence goes stale, and a Marketplace listing.

### Built with
Forge, Rovo, Jira and Confluence REST APIs, JavaScript. [check]

## Instructions for judges
1. Open the installation link and install the app on your test site. [check: link]
2. Create a Jira project with key **SEC** and a Confluence space with key **COMP**.
3. Load the sample data (a made-up company, Lumenpath Labs): set ATLASSIAN_SITE, ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN, then run `python3 sample-data/seed.py`. [check: where judges get the script, e.g. a public repo or a zip]
4. Open Rovo chat, pick **Audit Readiness Assistant**, and ask "Are we ready for SOC 2?"
5. Expected: 5 controls pass and 5 show gaps (access review overdue, a prod hotfix with no approver, a Sev1 with no postmortem, a critical CVE past its fix-by date, a vendor with no review).
6. Ask "Create the evidence page" and open the new page in the COMP space.
Note: Rovo needs to be enabled on the test site.

## Video script (target 3 to 4 minutes, public on YouTube, no copyrighted music)
| Time | Show | Say |
|---|---|---|
| 0:00 to 0:25 | Title card, then a messy Jira board | "Audits eat weeks because nobody knows which controls have evidence until the auditor asks." |
| 0:25 to 0:50 | Sample Jira project and Confluence space | "This is a made-up company. Its evidence is already here, scattered across tickets and pages." |
| 0:50 to 1:40 | Rovo chat: "Are we ready for SOC 2?" | "The agent runs a rule-based check on 10 controls: 5 pass, 5 have gaps, each with the ticket behind it." |
| 1:40 to 2:30 | "Why is change management failing?" then open the hotfix ticket | "A hotfix went to production during an incident with no approver and no test. Exactly what an auditor flags." |
| 2:30 to 3:10 | "Create the evidence page", then open it | "One page per audit: every control, its SOC 2 and ISO references, status and evidence links." |
| 3:10 to 3:40 | Status panel, then architecture slide | "Built on Forge: deterministic checks, Rovo for explanations, no data leaves the site." |
| 3:40 to 4:00 | Closing card | "Find your gaps before your auditor does." |
