# Audit Readiness Assistant (Codegeist 2026)

A Forge app for Jira and Confluence that checks SOC 2 and ISO 27001 evidence and finds gaps before the auditor does, with a Rovo agent that explains them.

## What's here so far
- `BUILD-PLAN.md`: schedule, setup commands and the Claude Code starting prompt
- `SUBMISSION-DRAFT.md`: Devpost description, judge steps and video script
- `controls.json`: 10 audit controls and their evidence rules
- `jira-issues.json`, `confluence-pages.json`: made-up Jira tickets and Confluence pages for a fictional company
- `seed.py`: loads them into your site (keep it next to the two JSON files)

These files sit at the top level for now. When you add the Forge app, you can move the data and script into a `sample-data/` folder, which is where the build plan expects them.

The Forge app itself goes in this repo once it's created with `forge create`.
