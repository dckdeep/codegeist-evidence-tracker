'use strict';

// The actions end to end, against a fake Jira and Confluence that serve the
// sample data in the shape the real REST APIs return.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { rawIssues, rawPages, SITE } = require('./fixtures');

const TODAY = '2026-12-18';

// Same behaviour as @forge/api's route: interpolated values are URL-encoded.
function route(strings, ...values) {
  return strings.reduce((out, s, i) => out + s + (i < values.length ? encodeURIComponent(values[i]) : ''), '');
}

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function fakeSite({ jiraPageSize = 100, confPageSize = 50, existingIndex = null } = {}) {
  const issues = rawIssues(TODAY);
  const pages = rawPages(TODAY);
  const calls = [];
  const written = [];

  async function requestJira(path, options = {}) {
    calls.push({ product: 'jira', path, options });
    assert.equal(path, '/rest/api/3/search/jql');
    const body = JSON.parse(options.body);
    const m = /labels in \(([^)]*)\)/.exec(body.jql);
    const wanted = m[1].split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
    assert.match(body.jql, /^project = "SEC" AND /);
    const matching = issues.filter((i) => i.fields.labels.some((l) => wanted.includes(l)));
    const start = body.nextPageToken ? Number(body.nextPageToken) : 0;
    const slice = matching.slice(start, start + jiraPageSize);
    const next = start + jiraPageSize < matching.length ? String(start + jiraPageSize) : undefined;
    return response(200, { issues: slice, nextPageToken: next, isLast: !next });
  }

  async function requestConfluence(path, options = {}) {
    calls.push({ product: 'confluence', path, options });
    const url = new URL(path, 'https://x');
    if (url.pathname === '/wiki/rest/api/content/search') {
      const cql = url.searchParams.get('cql');
      assert.match(cql, /space = "COMP"/);
      assert.equal(url.searchParams.get('expand'), 'body.storage,version,metadata.labels');
      const wanted = /label in \(([^)]*)\)/.exec(cql)[1].split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
      const matching = pages.filter((p) => p.metadata.labels.results.some((l) => wanted.includes(l.name)));
      const start = Number(url.searchParams.get('start'));
      const limit = Math.min(Number(url.searchParams.get('limit')), confPageSize);
      const results = matching.slice(start, start + limit);
      const more = start + limit < matching.length;
      return response(200, {
        results,
        size: results.length,
        _links: { base: `${SITE}/wiki`, ...(more ? { next: '/rest/api/content/search?next' } : {}) },
      });
    }
    if (url.pathname === '/wiki/api/v2/spaces') {
      return response(200, { results: url.searchParams.get('keys') === 'COMP' ? [{ id: '98304', key: 'COMP' }] : [] });
    }
    if (url.pathname === '/wiki/api/v2/pages' && (options.method || 'GET') === 'GET') {
      assert.equal(url.searchParams.get('title'), 'Evidence index');
      return response(200, { results: existingIndex ? [existingIndex] : [] });
    }
    if (url.pathname === '/wiki/api/v2/pages' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      written.push({ method: 'POST', body });
      return response(200, { id: '5555', title: body.title, version: { number: 1 }, _links: { base: `${SITE}/wiki`, webui: '/spaces/COMP/pages/5555' } });
    }
    if (url.pathname.startsWith('/wiki/api/v2/pages/') && options.method === 'PUT') {
      const body = JSON.parse(options.body);
      written.push({ method: 'PUT', path: url.pathname, body });
      return response(200, { id: body.id, title: body.title, version: body.version, _links: { base: `${SITE}/wiki`, webui: `/spaces/COMP/pages/${body.id}` } });
    }
    return response(404, { message: `no fake for ${path}` });
  }

  return { api: { requestJira, requestConfluence, route }, calls, written };
}

function makeApp(site, env = {}) {
  return createApp(site.api, { env, today: () => TODAY });
}

test('listControlStatus reads the site and returns 5 passes and 5 gaps', async () => {
  const site = fakeSite();
  const out = await makeApp(site).listControlStatus({ context: {} });
  assert.deepEqual(out.counts, { Pass: 5, Partial: 0, Gap: 5 });
  assert.equal(out.controls.length, 10);
  assert.equal(out.jiraProject, 'SEC');
  const cm = out.controls.find((c) => c.id === 'CM-01');
  assert.equal(cm.status, 'Gap');
  assert.match(cm.summary, /Hotfix/);
  assert.ok(cm.evidence.length <= 3);
  // One Jira search and one Confluence search, whatever the number of controls.
  assert.equal(site.calls.filter((c) => c.product === 'jira').length, 1);
  assert.equal(site.calls.filter((c) => c.product === 'confluence').length, 1);
});

test('results are the same when the APIs page through small pages', async () => {
  const site = fakeSite({ jiraPageSize: 3, confPageSize: 2 });
  const out = await makeApp(site).listControlStatus({});
  assert.deepEqual(out.counts, { Pass: 5, Partial: 0, Gap: 5 });
  assert.ok(site.calls.filter((c) => c.product === 'jira').length > 1);
});

test('listControlStatus accepts a list of IDs and rejects unknown ones', async () => {
  const app = makeApp(fakeSite());
  const some = await app.listControlStatus({ controlIds: 'ac-01, VM-01' });
  assert.deepEqual(some.controls.map((c) => c.id), ['AC-01', 'VM-01']);
  const bad = await app.listControlStatus({ controlIds: 'XX-99' });
  assert.match(bad.error, /Unknown control ID: XX-99/);
});

test('explainGap gives findings, links and a fix', async () => {
  const app = makeApp(fakeSite());
  const out = await app.explainGap({ controlId: 'vr-01' });
  assert.equal(out.id, 'VR-01');
  assert.equal(out.status, 'Gap');
  assert.match(out.findings.find((f) => f.severity === 'gap').message, /Payment gateway/);
  assert.match(out.howToFix, /vendor-review ticket/);
  assert.ok(out.evidence.every((e) => e.url && e.url.startsWith(SITE)));

  const pass = await app.explainGap({ inputs: { controlId: 'TR-01' } });
  assert.equal(pass.status, 'Pass');
  assert.equal(pass.howToFix, null);

  assert.match((await app.explainGap({})).error, /Say which control/);
});

test('draftEvidencePage creates the page the first time', async () => {
  const site = fakeSite();
  const out = await makeApp(site).draftEvidencePage({});
  assert.equal(out.page.created, true);
  assert.equal(out.page.url, `${SITE}/wiki/spaces/COMP/pages/5555`);
  assert.match(out.message, /Created the "Evidence index" page in space COMP/);
  const { body } = site.written[0];
  assert.equal(body.spaceId, '98304');
  assert.equal(body.body.representation, 'storage');
  const html = body.body.value;
  assert.equal((html.match(/<tr>/g) || []).length, 11); // header + 10 controls
  assert.equal((html.match(/<ac:parameter ac:name="colour">Red<\/ac:parameter>/g) || []).length, 5);
  assert.match(html, /Payment gateway/);
  assert.match(html, new RegExp(`href="${SITE}/browse/SEC-\\d+"`));
});

test('draftEvidencePage updates an existing page with the next version', async () => {
  const site = fakeSite({ existingIndex: { id: '777', title: 'Evidence index', version: { number: 4 } } });
  const out = await makeApp(site).draftEvidencePage({});
  assert.equal(out.page.created, false);
  assert.equal(site.written[0].method, 'PUT');
  assert.equal(site.written[0].path, '/wiki/api/v2/pages/777');
  assert.equal(site.written[0].body.version.number, 5);
});

test('project and space can be changed with Forge variables', async () => {
  const seen = [];
  const app = createApp({
    route,
    requestJira: async (path, options) => { seen.push(JSON.parse(options.body).jql); return response(200, { issues: [], isLast: true }); },
    requestConfluence: async (path) => { seen.push(new URL(path, 'https://x').searchParams.get('cql')); return response(200, { results: [], _links: {} }); },
  }, { env: { JIRA_PROJECT_KEY: 'OPS', CONFLUENCE_SPACE_KEY: 'SECDOCS' }, today: () => TODAY });
  const out = await app.listControlStatus({});
  assert.match(seen[0], /^project = "OPS" AND labels in \("access-review", /);
  assert.match(seen[1], /space = "SECDOCS" AND label in \(/);
  assert.equal(out.jiraProject, 'OPS');
  // Nothing found anywhere: every control is a gap or partial, except VM-01,
  // where no open vulnerabilities means nothing is past its fix-by date.
  assert.equal(out.counts.Pass, 1);
  assert.equal(out.controls.find((c) => c.status === 'Pass').id, 'VM-01');
});

test('API errors come back as a readable message', async () => {
  const { safe } = require('../src/app');
  const app = createApp({
    route,
    requestJira: async () => response(401, { errorMessages: ['Unauthorized'] }),
    requestConfluence: async () => response(200, { results: [], _links: {} }),
  }, { today: () => TODAY });
  const out = await safe((p) => app.listControlStatus(p))({});
  assert.match(out.error, /You don't have permission to search Jira project SEC/);
});

test('other API errors keep the status and detail', async () => {
  const { safe } = require('../src/app');
  const app = createApp({
    route,
    requestJira: async () => response(500, { errorMessages: ['Internal error'] }),
    requestConfluence: async () => response(200, { results: [], _links: {} }),
  }, { today: () => TODAY });
  const out = await safe((p) => app.listControlStatus(p))({});
  assert.match(out.error, /Jira search failed with HTTP 500: .*Internal error/);
});

test('a Jira project the person cannot see gets a plain explanation', async () => {
  const { safe } = require('../src/app');
  const app = createApp({
    route,
    requestJira: async () => response(400, { errorMessages: ["The value 'SEC' does not exist for the field 'project'."] }),
    requestConfluence: async () => response(200, { results: [], _links: {} }),
  }, { today: () => TODAY });
  const out = await safe((p) => app.listControlStatus(p))({});
  assert.match(out.error, /Jira project SEC was not found, or you don't have access to it/);
});

test('READ_AS picks who the app reads as, and defaults to the user', () => {
  const { settings, clientFor } = require('../src/app');
  assert.equal(settings({}).readAs, 'user');
  assert.equal(settings({ READ_AS: ' App ' }).readAs, 'app');
  assert.equal(settings({ READ_AS: 'user' }).readAs, 'user');
  assert.equal(settings({ READ_AS: 'something else' }).readAs, 'user');
  const clients = { asApp: () => 'app client', asUser: () => 'user client' };
  assert.equal(clientFor('user', clients), 'user client');
  assert.equal(clientFor('app', clients), 'app client');
});

test('results say whose permissions they were read with', async () => {
  const asUserApp = makeApp(fakeSite());
  const status = await asUserApp.listControlStatus({});
  assert.equal(status.readAs, 'user');
  assert.match(status.scopeNote, /that you can open/);
  const explained = await asUserApp.explainGap({ controlId: 'AC-01' });
  assert.equal(explained.readAs, 'user');

  const asAppApp = makeApp(fakeSite(), { READ_AS: 'app' });
  const page = await asAppApp.getStatus();
  assert.equal(page.readAs, 'app');
  assert.match(page.scopeNote, /whoever asks/);
});

test('the evidence page says whose view it was built from', () => {
  const { evidencePageStorage } = require('../src/rules/report');
  const report = { today: TODAY, counts: { Pass: 0, Partial: 0, Gap: 0 }, results: [] };
  assert.match(evidencePageStorage(report, { readAs: 'user' }), /only the tickets and pages that the person who published it could open/);
  assert.match(evidencePageStorage(report, { readAs: 'app' }), /everything the app can read/);
  assert.doesNotMatch(evidencePageStorage(report, {}), /could open|can read/);
});

test('a missing Allow access consent reaches Forge instead of being swallowed', async () => {
  const { safe } = require('../src/app');
  const consent = Object.assign(new Error('Authentication Required'), { name: 'NEEDS_AUTHENTICATION_ERR' });
  await assert.rejects(safe(async () => { throw consent; })({}), (err) => err === consent);
  const other = await safe(async () => { throw new Error('boom'); })({});
  assert.match(other.error, /boom/);
});
