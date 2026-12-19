# Audit Readiness Assistant (Codegeist 2026)

[![Tests](https://github.com/dckdeep/codegeist-evidence-tracker/actions/workflows/test.yml/badge.svg)](https://github.com/dckdeep/codegeist-evidence-tracker/actions/workflows/test.yml)

A Forge app for Jira and Confluence that checks SOC 2 and ISO 27001 evidence and finds gaps before the auditor does, with a Rovo agent that explains them.

## Install

**[Install Audit Readiness Assistant on your Atlassian site](https://developer.atlassian.com/console/install/faf59e7a-98ee-4fb4-9c19-1387c7d89316?signature=AYABeNU%2BKDNEsP%2BlxcPXbaBv5jIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBm9WTDyAQsO%2FlRzG0kQQR8wAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDL8z6TqGlSYvlGIqAQIBEIA7DShhYZ5LE7jxGnVhZ7FJS1dnl4GORH2oLwxdpdtFJlx7BXC8hfZxUCnW3UtKa6nQeWTauqAlNaTEdysAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEaTdBlpMEYSxn6J3wouk5FAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMuyKU%2FvfPIXIopsYmAgEQgDu2qsHUdDjx5BO2GpSXzQDmwXL4GF2Z7iA1tWjhCeTbMpi2BNJBn4lbUwdDvde2QjbANq8yddZ6iP%2F3jwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYg5kBnmDV7NmZHljWR9NuMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwG8lRItYhQeP%2BA55sCARCAO7BLO7X2R9uH85fVcujMeOK6cf%2B9Q49BTFOVi62xhUUj5GbCn8pJj%2FpIRfDoIpb40SV5nlXw2zBKHCxJAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIAfXKVJAdThvXrju1gBXJT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKKVV7QDWD9PV5y6XKDde%2BUvxR%2FwV9j%2FcmOANfonmWnwMytqYE2%2BcMHOd1j%2BxulYM1fHxFJKwOaFXTIgj3OpTSjTB0%3D&product=jira&product=confluence)** (Jira and Confluence, one link). Then create Jira project **SEC** and Confluence space **COMP** and load the sample data with `sample-data/seed.py`, as described under "Deploy" below.

## What it does

- **Gap check.** Checks 10 audit controls (`controls.json`) against Jira tickets (JQL by label) and Confluence pages (CQL by label). Each control comes back as **Pass**, **Partial** or **Gap**, with the tickets and pages behind it. The rules are plain code, not a model, so the same data always gives the same answer.
- **Rovo agent, "Audit Readiness Assistant".** Three actions:
  - `list-control-status`: the status of every control, or of the IDs you name.
  - `explain-gap`: one control in detail: what it needs, each finding, the evidence links and how to fix it.
  - `draft-evidence-page`: creates or updates an **Evidence index** page in Confluence. It has a table of each control, its SOC 2 and ISO 27001 mapping, status, evidence links and gap notes.
- **MCP server, "Audit Readiness"** (`rovo:mcp`): the same three actions as MCP tools. MCP clients outside Rovo, such as Claude, Cursor or VS Code, can run the check through Atlassian's MCP server. The tool descriptions name the controls, so a client can use them without the agent's prompt. `draft-evidence-page` writes to Confluence, and its description says so.
- **Jira page "Audit readiness"** (in Jira's Apps menu): the 10 controls with their status, plus buttons to run the check again and to update the evidence index page.

On the sample data the check gives **5 passes** (AC-02, AC-03, BK-01, TR-01, PL-01) and **5 gaps**:

| Control | Gap |
|---|---|
| AC-01 | The latest access review is 130 days old (limit 92). |
| CM-01 | The DB pool hotfix has no approver and no test record. |
| IR-01 | The SEV1 checkout incident has no postmortem. |
| VM-01 | The critical OpenSSL CVE is past its 7-day fix-by date. |
| VR-01 | The payment gateway is in the vendor register with no review. |

## Layout

```
manifest.yml               Forge modules: rovo:agent, rovo:mcp, 3 actions, Jira global page
controls.json              the 10 controls and their evidence rules
src/index.js               Forge entry points (asUser or asApp + route)
src/app.js                 the actions and the page resolver
src/rules/evaluate.js      the gap check: plain functions, no API calls
src/rules/report.js        evidence page HTML and the agent's answers
src/atlassian/fetch.js     Jira and Confluence search, with paging
src/atlassian/evidencePage.js  create or update the evidence index (Confluence v2)
src/lib/                   dates, ADF and storage-format text, normalising API records
src/frontend/index.jsx     the Jira page (UI Kit)
sample-data/               made-up Jira tickets and Confluence pages, and seed.py
test/                      unit tests (node --test)
```

## Run the tests

```bash
npm install
npm test
```

The tests use the sample data. `test/manifest.test.js` also checks the manifest's wiring: every agent action and MCP tool leads to a handler that `src/index.js` exports, and the tool descriptions list the same controls as `controls.json`. They build the tickets and pages the way `seed.py` creates them on a site, then run them through the same code the app uses. A fake Jira and Confluence API stands in for your site. Nothing connects to Atlassian.

## Deploy (on your own machine)

You need:
- **Node.js** 22.23.4 or newer in the 22.x line, or 24.22.1 or newer in the 24.x line. The Forge CLI won't run on older versions.
- **An Atlassian developer account**: sign up at developer.atlassian.com.
- **Two API tokens** from id.atlassian.com → Security → API tokens:
  - one made with **Create API token with scopes** for the **Forge** app, used by `forge login`
  - one **classic** token, used by `seed.py`

Atlassian shows each token only once. Keep them out of this repo.

```bash
npm install -g @forge/cli@latest
forge login
forge register                       # first time only: creates the app and writes its ID into manifest.yml
npm install
forge lint                           # also checks the scopes against the API calls
forge site provision                 # first time only: demo site with Rovo
forge deploy
forge install --demo-site            # pick Jira
forge install --demo-site --product confluence
```

The app must be installed on **both Jira and Confluence** on the same site, because the check reads from both. After `forge register`, commit the changed `manifest.yml` so the app ID stays the same.

Then create Jira project **SEC** and Confluence space **COMP** on the site, and load the sample data:

```bash
export ATLASSIAN_SITE=https://<your-site>.atlassian.net
export ATLASSIAN_EMAIL=<your atlassian email>
export ATLASSIAN_API_TOKEN=<classic API token>
python3 sample-data/seed.py --dry-run
python3 sample-data/seed.py
```

### Settings

By default the check reads project `SEC` and space `COMP` and writes a page called `Evidence index`. To change them:

```bash
forge variables set JIRA_PROJECT_KEY OPS
forge variables set CONFLUENCE_SPACE_KEY SECDOCS
forge variables set EVIDENCE_PAGE_TITLE "SOC 2 evidence index"
forge deploy
```

### Who the app reads as

By default the app reads and writes **as the person asking** (`asUser()`). The Jira page, the Rovo agent and the MCP tools only see the tickets and pages that person can open, so nobody learns about evidence they aren't allowed to see. Two things follow from that:

- The first time someone uses the app, Atlassian asks them to **Allow access** so the app can act for them.
- Two people can get different results if they can open different tickets. Each answer says whose permissions it used, and the evidence index page notes that it lists only what its publisher could open.

To read and write as the app instead, so that everyone gets the same answer whatever their own access:

```bash
forge variables set READ_AS app
forge deploy
```

With `READ_AS=app`, anyone who can use the agent or the MCP tools sees the check's results for the whole project and space, including ticket titles and links, even if they can't open those tickets themselves. Use it only when the project and space are open to the same people who can use the app.

## How the rules read evidence

- **Jira evidence date:** due date, else resolution date, else created date. `seed.py` sets the due date because Jira won't let you backdate tickets.
- **Confluence evidence date:** the page's `Review date: YYYY-MM-DD` line, else when it was last updated.
- **Approver, test, owner:** `Approver:`, `Test:` and `Owner:` lines in the ticket or page. A value of "none", "n/a", "tbd" or "not yet written" counts as missing.
- **Postmortems:** an incident counts as covered when its description names a page labelled `postmortem`, or the page mentions the issue key. The page must come within 10 days of resolution. A Sev1 or Sev2 resolved less than 10 days ago with no postmortem shows as Partial, not Gap.
- **Vendors:** every vendor in the first column of the vendor register table needs a completed `vendor-review` ticket from the last year that names it.
- **Partial:** one of two required sources is out of date, an event-based control has no events in the last 90 days, or a postmortem isn't due yet.

The SOC 2 and ISO 27001 references are common mapping points, not an audit opinion.
