'use strict';

// Turn raw Jira issues and Confluence pages into the small, flat records the
// rules work on. The rules never see raw API responses, so they can be tested
// on the sample data without a site.

const { toDay } = require('./dates');
const { adfToText, storageToText, findField } = require('./text');

const PRIORITY_NAMES = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];

function lower(list) {
  return (list || []).map((l) => String(l).toLowerCase());
}

/**
 * @param raw   an issue from POST /rest/api/3/search/jql
 * @param siteUrl e.g. https://example.atlassian.net, used for links (optional)
 */
function normalizeJiraIssue(raw, siteUrl) {
  const f = raw.fields || {};
  const text = adfToText(f.description);
  const statusCategory = f.status && f.status.statusCategory && f.status.statusCategory.key;
  // seed.py writes "Priority: X" into the description when the project has no
  // priority field; that line wins over the field, which would then hold Jira's default.
  const written = findField(text, 'Priority');
  const writtenPriority = written && PRIORITY_NAMES.find((p) => p.toLowerCase() === written.toLowerCase());
  const done = statusCategory === 'done' || Boolean(f.resolutiondate);
  const dueDate = toDay(f.duedate);
  // Many workflows move a ticket to Done without setting a resolution, which
  // leaves resolutiondate empty. The day it moved to Done says the same thing.
  const resolutionDate = toDay(f.resolutiondate) || (done ? toDay(f.statuscategorychangedate) : null);
  const created = toDay(f.created);
  return {
    source: 'jira',
    key: raw.key,
    title: f.summary || raw.key,
    labels: lower(f.labels),
    done,
    status: (f.status && f.status.name) || null,
    priority: writtenPriority || (f.priority && f.priority.name) || null,
    dueDate,
    resolutionDate,
    created,
    // Evidence date: due date when set (seed.py uses it, since Jira can't be
    // backdated), else the day it was resolved or moved to Done, else creation date.
    evidenceDate: dueDate || resolutionDate || created,
    text,
    url: siteUrl ? `${siteUrl.replace(/\/$/, '')}/browse/${raw.key}` : `/browse/${raw.key}`,
  };
}

/**
 * @param raw  a page from GET /wiki/rest/api/content/search with
 *             expand=body.storage,version,metadata.labels
 * @param wikiBase e.g. https://example.atlassian.net/wiki (the response's _links.base)
 */
function normalizeConfluencePage(raw, wikiBase) {
  const storage = (raw.body && raw.body.storage && raw.body.storage.value) || '';
  const text = storageToText(storage);
  const labels = (raw.metadata && raw.metadata.labels && raw.metadata.labels.results) || [];
  const reviewDate = toDay(findField(text, 'Review date'));
  const updated = toDay(raw.version && (raw.version.when || raw.version.createdAt));
  const webui = raw._links && raw._links.webui;
  return {
    source: 'confluence',
    id: String(raw.id),
    key: String(raw.id),
    title: raw.title,
    labels: lower(labels.map((l) => l.name)),
    reviewDate,
    updated,
    // Evidence date: the page's "Review date:" line, else when it was last updated.
    evidenceDate: reviewDate || updated,
    owner: findField(text, 'Owner'),
    text,
    storage,
    url: webui ? `${(wikiBase || '').replace(/\/$/, '')}${webui}` : null,
  };
}

module.exports = { normalizeJiraIssue, normalizeConfluencePage };
