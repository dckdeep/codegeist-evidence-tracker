'use strict';

// Reads evidence from Jira (JQL by label) and Confluence (CQL by label).
// `api` is { requestJira, requestConfluence, route } — asUser() or asApp()
// from @forge/api in the app, a stub in the tests. With asUser(), Jira and
// Confluence only return what the person asking is allowed to see.

const { normalizeJiraIssue, normalizeConfluencePage } = require('../lib/normalize');

const JIRA_FIELDS = ['summary', 'labels', 'status', 'priority', 'duedate', 'resolutiondate', 'created', 'description'];
const JIRA_PAGE = 100;
const CONF_PAGE = 50;
const MAX_PAGES = 20; // 2,000 issues or 1,000 pages is far more than a demo needs

function quoteList(values) {
  return values.map((v) => `"${String(v).replace(/["\\]/g, '\\$&')}"`).join(', ');
}

async function readJson(res, what, explain) {
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch (e) { /* ignore */ }
    const friendly = explain && explain(res.status, detail);
    if (friendly) throw new Error(friendly);
    throw new Error(`${what} failed with HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return res.json();
}

// Jira answers a JQL search for a project you can't see (or that doesn't
// exist) with HTTP 400 "The value 'SEC' does not exist for the field 'project'".
function explainJira(projectKey) {
  return (status, detail) => {
    if (status === 400 && /does not exist for the field 'project'/i.test(detail)) {
      return `Jira project ${projectKey} was not found, or you don't have access to it. `
        + 'Ask a Jira admin for access, or set the JIRA_PROJECT_KEY variable.';
    }
    if (status === 401 || status === 403) {
      return `You don't have permission to search Jira project ${projectKey}.`;
    }
    return null;
  };
}

function explainConfluence(spaceKey) {
  return (status) => ((status === 401 || status === 403)
    ? `You don't have permission to search Confluence space ${spaceKey}.`
    : null);
}

async function searchJira(api, { projectKey, labels }) {
  if (!labels.length) return [];
  const jql = `project = "${projectKey}" AND labels in (${quoteList(labels)}) ORDER BY created DESC`;
  const issues = [];
  let nextPageToken;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body = { jql, fields: JIRA_FIELDS, maxResults: JIRA_PAGE };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const res = await api.requestJira(api.route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await readJson(res, 'Jira search', explainJira(projectKey));
    issues.push(...(data.issues || []));
    nextPageToken = data.nextPageToken;
    if (!nextPageToken || data.isLast) break;
  }
  return issues;
}

async function searchConfluence(api, { spaceKey, labels }) {
  if (!labels.length) return { pages: [], base: null };
  const cql = `type = page AND space = "${spaceKey}" AND label in (${quoteList(labels)})`;
  const expand = 'body.storage,version,metadata.labels';
  const pages = [];
  let base = null;
  let start = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await api.requestConfluence(
      api.route`/wiki/rest/api/content/search?cql=${cql}&limit=${CONF_PAGE}&start=${start}&expand=${expand}`,
      { headers: { Accept: 'application/json' } },
    );
    const data = await readJson(res, 'Confluence search', explainConfluence(spaceKey));
    base = base || (data._links && data._links.base) || null;
    const results = data.results || [];
    pages.push(...results);
    // Confluence may return fewer than `limit` (it caps page size when bodies
    // are expanded), so follow `next` and move on by what actually came back.
    if (!results.length || !(data._links && data._links.next)) break;
    start += results.length;
  }
  return { pages, base };
}

/**
 * Fetch and normalise all evidence for the given labels.
 * Returns { issues, pages, siteUrl }.
 */
async function fetchEvidence(api, { projectKey, spaceKey, labels }) {
  const [rawIssues, conf] = await Promise.all([
    searchJira(api, { projectKey, labels: labels.jira }),
    searchConfluence(api, { spaceKey, labels: labels.confluence }),
  ]);
  // Confluence reports its base URL (https://site.atlassian.net/wiki); the Jira
  // site is the same host, which gives us browse links without another call.
  const siteUrl = conf.base ? conf.base.replace(/\/wiki\/?$/, '') : null;
  return {
    siteUrl,
    issues: rawIssues.map((r) => normalizeJiraIssue(r, siteUrl)),
    pages: conf.pages.map((p) => normalizeConfluencePage(p, conf.base)),
  };
}

module.exports = { fetchEvidence, searchJira, searchConfluence };
