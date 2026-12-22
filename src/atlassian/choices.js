'use strict';

// Lists the Jira projects and Confluence spaces for the picker on the status
// page. `api` must read as the person asking, so the lists only hold what
// that person can open.

const { isConsentError, readJson } = require('../lib/errors');

const PROJECT_PAGE = 50;
const SPACE_PAGE = 250;
const MAX_PAGES = 20;
const ACCEPT_JSON = { headers: { Accept: 'application/json' } };

function byName(a, b) {
  return a.name.localeCompare(b.name);
}

async function listProjects(api) {
  const out = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await readJson(
      await api.requestJira(api.route`/rest/api/3/project/search?startAt=${out.length}&maxResults=${PROJECT_PAGE}&orderBy=name`, ACCEPT_JSON),
      'Jira project list',
    );
    const values = data.values || [];
    out.push(...values.map((p) => ({ key: p.key, name: p.name || p.key })));
    if (!values.length || data.isLast !== false) break;
  }
  return out.sort(byName);
}

async function listSpaces(api) {
  const out = [];
  let cursor = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const path = cursor
      ? api.route`/wiki/api/v2/spaces?status=current&limit=${SPACE_PAGE}&cursor=${cursor}`
      : api.route`/wiki/api/v2/spaces?status=current&limit=${SPACE_PAGE}`;
    const data = await readJson(await api.requestConfluence(path, ACCEPT_JSON), 'Confluence space list');
    // Personal spaces rarely hold audit evidence and would drown the list.
    out.push(...(data.results || [])
      .filter((s) => s.type !== 'personal')
      .map((s) => ({ key: s.key, name: s.name || s.key })));
    const next = data._links && data._links.next;
    cursor = next ? new URL(next, 'https://site.invalid').searchParams.get('cursor') : null;
    if (!cursor) break;
  }
  return out.sort(byName);
}

/** Both lists. One that can't be read comes back empty, and the page then asks for the key instead. */
async function listChoices(api) {
  const [projects, spaces] = await Promise.allSettled([listProjects(api), listSpaces(api)]);
  for (const r of [projects, spaces]) {
    if (r.status === 'rejected') {
      if (isConsentError(r.reason)) throw r.reason;
      console.error(r.reason);
    }
  }
  return { projects: projects.value || [], spaces: spaces.value || [] };
}

module.exports = { listChoices };
