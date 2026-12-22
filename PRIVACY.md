# Privacy policy: Audit Readiness Assistant

Last updated: 19 December 2026

Audit Readiness Assistant is a Forge app for Jira and Confluence, built by Deep Kandpal for the Codegeist 2026 hackathon. This page explains what data the app uses.

## What the app reads

When someone opens the "Audit readiness" page in Jira, asks the Audit Readiness Assistant agent in Rovo, or calls the app's MCP tools, the app reads from the site it is installed on:

- **Jira:** issues in one project (key `SEC` by default, or the one the person chooses) that carry the labels in its control list. It reads the summary, labels, status, priority, due date, resolution date, the date its status category last changed, created date and description.
- **Confluence:** pages in one space (key `COMP` by default, or the one the person chooses) that carry the labels in its control list. It reads the title, labels, body and last-updated date.

When someone opens the project and space picker, the app also lists the names and keys of the projects and spaces that person can open.

The app reads the default project and space as itself (the app's own permissions on the site), not as the person asking. It reads any other project or space, and the picker's lists, with the permissions of the person asking.

The built-in sample data ships with the app. Using it reads nothing from the site.

## What the app writes

When asked to, the app creates or updates one Confluence page, "Evidence index", in the same space (or in the space the person chooses). For another project or the sample data, the page's title says so. It never replaces a page that it didn't write. That page lists each control, its status and links to the issues and pages behind it.

## What the app stores and sends

- **No storage:** the app stores no data of its own. Each check reads the data when it runs and keeps nothing afterwards.
- **No calls outside Atlassian:** the app only calls the Jira and Confluence APIs of the site it is installed on. It runs on Atlassian's Forge platform and sends no data to any other service.
- **Error logs:** if a check fails, the app logs the error message to Forge's logs, which the developer can see for troubleshooting. These messages describe the failed request, such as an HTTP status, not the content of your issues or pages.
- **Rovo:** questions to the agent and its answers are handled by Atlassian Rovo under Atlassian's own terms and privacy policy.

## Personal data

The app does not collect, copy or store personal data. Issues and pages it reads may name people, for example an approver, and the evidence page and the agent's answers can repeat those names, inside the same Atlassian site.

## Removing the app

Uninstalling the app stops all access. The "Evidence index" page stays in Confluence until you delete it.

## Contact

Questions or problems: open an issue at https://github.com/dckdeep/codegeist-evidence-tracker/issues.
