'use strict';

// Creates or updates the "Evidence index" page in the compliance space with
// the Confluence v2 API. `api` is { requestConfluence, route }.

async function readJson(res, what) {
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch (e) { /* ignore */ }
    throw new Error(`${what} failed with HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return res.json();
}

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

async function upsertEvidencePage(api, { spaceKey, title, storage }) {
  const spaces = await readJson(
    await api.requestConfluence(api.route`/wiki/api/v2/spaces?keys=${spaceKey}`, { headers: { Accept: 'application/json' } }),
    'Confluence space lookup',
  );
  const space = (spaces.results || [])[0];
  if (!space) {
    throw new Error(`Confluence space ${spaceKey} was not found, or you don't have access to it. `
      + 'Create it, ask for access, or set the CONFLUENCE_SPACE_KEY variable.');
  }

  const found = await readJson(
    await api.requestConfluence(
      api.route`/wiki/api/v2/pages?space-id=${space.id}&title=${title}&status=current`,
      { headers: { Accept: 'application/json' } },
    ),
    'Confluence page lookup',
  );
  const existing = (found.results || [])[0];
  const body = { representation: 'storage', value: storage };

  let page;
  if (existing) {
    page = await readJson(
      await api.requestConfluence(api.route`/wiki/api/v2/pages/${existing.id}`, {
        method: 'PUT',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          id: existing.id,
          status: 'current',
          title,
          body,
          version: { number: ((existing.version && existing.version.number) || 1) + 1, message: 'Updated by Audit Readiness Assistant' },
        }),
      }),
      'Confluence page update',
    );
  } else {
    page = await readJson(
      await api.requestConfluence(api.route`/wiki/api/v2/pages`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ spaceId: space.id, status: 'current', title, body }),
      }),
      'Confluence page create',
    );
  }

  const base = page._links && page._links.base;
  const webui = page._links && page._links.webui;
  return {
    id: page.id,
    title: page.title || title,
    created: !existing,
    version: page.version && page.version.number,
    url: base && webui ? `${base}${webui}` : webui || null,
  };
}

module.exports = { upsertEvidencePage };
