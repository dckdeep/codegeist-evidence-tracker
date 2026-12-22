'use strict';

// Reads evidence from Jira (JQL by label) and Confluence (CQL by label).
// `api` is { requestJira, requestConfluence, route }: asApp() or asUser() from
// @forge/api in the app, a stub in the tests.

const { normalizeJiraIssue, normalizeConfluencePage } = require('../lib/normalize');
const { FriendlyError, readJson } = require('../lib/errors');

const JIRA_FIELDS = ['summary', 'labels', 'status', 'statuscategorychangedate', 'priority', 'duedate', 'resolutiondate', 'created', 'description'];
const JIRA_PAGE = 100;
const CONF_PAGE = 50;
const MAX_PAGES = 20; // 2,000 issues or 1,000 pages is far more than a demo needs
const ACCEPT_JSON = { headers: { Accept: 'application/json' } };

function quoteList(values) {
  return values.map((v) => `"${String(v).replace(/["\\]/g, '\\$&')}"`).join(', ');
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
    const data = await readJson(res, 'Jira search');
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
      ACCEPT_JSON,
    );
    const data = await readJson(res, 'Confluence search');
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

/** False only when Jira says the project isn't there (or this reader can't see it). */
async function projectExists(api, projectKey) {
  const res = await api.requestJira(api.route`/rest/api/3/project/${projectKey}`, ACCEPT_JSON);
  return res.status !== 404;
}

/** False only when Confluence answers and doesn't list the space. */
async function spaceExists(api, spaceKey) {
  const res = await api.requestConfluence(api.route`/wiki/api/v2/spaces?keys=${spaceKey}`, ACCEPT_JSON);
  if (!res.ok) return true;
  return ((await res.json()).results || []).length > 0;
}

/**
 * Run a search, and when it fails or finds nothing, work out whether that is
 * because the project or space isn't there. Asking directly is safer than
 * reading the error text, which Jira translates into the site's language.
 */
async function searchOrExplain({ search, isEmpty, exists, notFound, product }) {
  let result;
  try {
    result = await search();
  } catch (err) {
    if ((err.status === 400 || err.status === 404) && !(await exists())) {
      throw new FriendlyError(notFound, { setupNeeded: true });
    }
    if (err.status === 401 || err.status === 403) {
      throw new FriendlyError(
        `${product} search failed with HTTP ${err.status}. Check that the app is installed on ${product} and that you can open it.`,
        { setupNeeded: true },
      );
    }
    throw err;
  }
  if (isEmpty(result) && !(await exists())) throw new FriendlyError(notFound, { setupNeeded: true });
  return result;
}

/**
 * Fetch and normalise all evidence for the given labels.
 * Returns { issues, pages, siteUrl }.
 */
async function fetchEvidence(api, { projectKey, spaceKey, labels }) {
  const [rawIssues, conf] = await Promise.all([
    searchOrExplain({
      search: () => searchJira(api, { projectKey, labels: labels.jira }),
      isEmpty: (issues) => !issues.length,
      exists: () => projectExists(api, projectKey),
      notFound: `Jira project ${projectKey} was not found, or you can't open it.`,
      product: 'Jira',
    }),
    searchOrExplain({
      search: () => searchConfluence(api, { spaceKey, labels: labels.confluence }),
      isEmpty: (found) => !found.pages.length,
      exists: () => spaceExists(api, spaceKey),
      notFound: `Confluence space ${spaceKey} was not found, or you can't open it.`,
      product: 'Confluence',
    }),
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
