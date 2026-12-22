'use strict';

// What someone meets on a site the app knows nothing about: the sample data,
// choosing a project and space, and whose permissions each check uses.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp, safe } = require('../src/app');
const { rawIssues, rawPages, SITE } = require('./fixtures');

const TODAY = '2026-12-22';

function route(strings, ...values) {
  return strings.reduce((out, s, i) => out + s + (i < values.length ? encodeURIComponent(values[i]) : ''), '');
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

/** A site with the given projects and spaces. Evidence lives only in `evidenceIn`. */
function site({ projects = [], spaces = [], evidenceIn = [], page = null, notFoundStatus = 400 } = {}) {
  const calls = [];
  const written = [];
  return {
    calls,
    written,
    route,
    async requestJira(path, options = {}) {
      calls.push(`jira ${path}`);
      const url = new URL(path, SITE);
      if (url.pathname === '/rest/api/3/search/jql') {
        const { jql } = JSON.parse(options.body);
        calls.push(jql);
        const key = /^project = "([^"]*)"/.exec(jql)[1];
        if (!projects.includes(key)) {
          // A German site: the error text can't be relied on.
          return notFoundStatus === 200
            ? response(200, { issues: [], isLast: true })
            : response(notFoundStatus, { errorMessages: [`Der Wert '${key}' ist für das Feld 'project' nicht vorhanden.`] });
        }
        return response(200, { issues: evidenceIn.includes(key) ? rawIssues(TODAY, key) : [], isLast: true });
      }
      if (url.pathname === '/rest/api/3/project/search') {
        const start = Number(url.searchParams.get('startAt'));
        const values = projects.slice(start, start + 2).map((key) => ({ key, name: `${key} project` }));
        return response(200, { values, isLast: start + 2 >= projects.length });
      }
      const key = decodeURIComponent(url.pathname.split('/').pop());
      return projects.includes(key) ? response(200, { key }) : response(404, {});
    },
    async requestConfluence(path, options = {}) {
      calls.push(`confluence ${path}`);
      const url = new URL(path, SITE);
      if (url.pathname === '/wiki/rest/api/content/search') {
        const key = /space = "([^"]*)"/.exec(url.searchParams.get('cql'))[1];
        return response(200, { results: evidenceIn.includes(key) ? rawPages(TODAY) : [], _links: { base: `${SITE}/wiki` } });
      }
      if (url.pathname === '/wiki/api/v2/spaces' && url.searchParams.get('keys')) {
        const key = url.searchParams.get('keys');
        return response(200, { results: spaces.includes(key) ? [{ id: '9', key }] : [] });
      }
      if (url.pathname === '/wiki/api/v2/spaces') {
        const start = Number(url.searchParams.get('cursor') || 0);
        const results = spaces.slice(start, start + 2).map((key) => ({ key, name: `${key} space`, type: key[0] === '~' ? 'personal' : 'global' }));
        const next = start + 2 < spaces.length ? { next: `/wiki/api/v2/spaces?limit=250&cursor=${start + 2}` } : {};
        return response(200, { results, _links: next });
      }
      if (url.pathname === '/wiki/api/v2/pages' && !options.method) return response(200, { results: page ? [page] : [] });
      const body = JSON.parse(options.body);
      written.push({ method: options.method, body });
      return response(200, { id: '55', title: body.title, version: { number: 1 }, _links: { base: `${SITE}/wiki`, webui: '/p/55' } });
    },
  };
}

function never(name) {
  const fail = async () => { throw new Error(`${name} must not be used`); };
  return { route, requestJira: fail, requestConfluence: fail };
}

function build(appClient, userClient) {
  return createApp(appClient, { env: {}, today: () => TODAY, userApi: () => userClient });
}

test('the sample needs nothing from the site', async () => {
  const app = build(never('the app client'), never('the user client'));
  const out = await app.getStatus({ useSampleData: true });
  assert.deepEqual(out.counts, { Pass: 5, Partial: 0, Gap: 5 });
  assert.equal(out.sampleData, true);
  assert.match(out.note, /made-up company/);
  // Nothing may look like a ticket on the reader's own site.
  const refs = out.results.flatMap((r) => [...r.evidence, ...r.findings.flatMap((f) => f.refs)]);
  assert.ok(refs.length > 10);
  assert.ok(refs.every((r) => r.url === null));
  // Rovo links anything shaped like a Jira key, even when there is no such ticket.
  assert.doesNotMatch(JSON.stringify(out.results.map((r) => [r.summary, r.findings, r.evidence])), /\b(SEC|DEMO)-\d+/);
});

test('the sample gives the same result on any day', async () => {
  for (const day of ['2026-12-22', '2027-02-28', '2028-02-29', '2031-07-01']) {
    const app = createApp(never('any client'), { env: {}, today: () => day });
    assert.deepEqual((await app.getStatus({ useSampleData: true })).counts, { Pass: 5, Partial: 0, Gap: 5 }, day);
  }
});

test('the agent can use the sample too, even when it sends the flag as text', async () => {
  const app = build(never('the app client'), never('the user client'));
  const status = await app.listControlStatus({ useSampleData: 'true' });
  assert.equal(status.sampleData, true);
  assert.equal(status.controls.length, 10);
  const gap = await app.explainGap({ inputs: { controlId: 'CM-01', useSampleData: true } });
  assert.equal(gap.sampleData, true);
  assert.match(gap.findings[0].message, /^Sample ticket 10 "Hotfix/);
  for (const answer of [status, gap]) {
    assert.match(answer.links, /do not build URLs/);
    assert.doesNotMatch(JSON.stringify(answer), /"url"|https?:|\b(SEC|DEMO)-\d+/);
  }
  assert.match(gap.howToFix, /Approver/);
});

test('false, empty and missing flags all mean the real site', async () => {
  for (const useSampleData of [false, 'false', '', null, undefined]) {
    const app = build(site({ projects: ['SEC'], spaces: ['COMP'], evidenceIn: ['SEC', 'COMP'] }), never('the user client'));
    const out = await app.listControlStatus({ useSampleData });
    assert.equal(out.sampleData, undefined);
    assert.equal(out.jiraProject, 'SEC');
    assert.deepEqual(out.counts, { Pass: 5, Partial: 0, Gap: 5 });
  }
});

test('a fresh site gets a plain message and the offer to set up', async () => {
  for (const notFoundStatus of [400, 200]) {
    const app = build(site({ spaces: ['COMP'], notFoundStatus }), never('the user client'));
    const out = await safe((p) => app.getStatus(p))({});
    assert.deepEqual(out, { error: "Jira project SEC was not found, or you can't open it.", setupNeeded: true });
  }
  const noSpace = build(site({ projects: ['SEC'], evidenceIn: ['SEC'] }), never('the user client'));
  const out = await safe((p) => noSpace.getStatus(p))({});
  assert.deepEqual(out, { error: "Confluence space COMP was not found, or you can't open it.", setupNeeded: true });
});

test('a 400 for another reason is not reported as a missing project', async () => {
  const client = site({ projects: ['SEC'], spaces: ['COMP'] });
  const { requestJira } = client;
  client.requestJira = async (path, options) => (path.includes('/search/jql') ? response(400, { errorMessages: ['Bad field'] }) : requestJira(path, options));
  const out = await safe((p) => build(client, never('the user client')).getStatus(p))({});
  assert.match(out.error, /Jira search failed with HTTP 400: .*Bad field/);
  assert.equal(out.setupNeeded, undefined);
});

test('the default project is read as the app, any other as the person asking', async () => {
  const world = { projects: ['SEC', 'OPS'], spaces: ['COMP', 'DOCS'], evidenceIn: ['OPS', 'DOCS'] };
  const cases = [
    { payload: { jiraProject: 'ops', confluenceSpace: 'DOCS' }, jql: /^project = "OPS"/ },
    { payload: { jiraProject: 'OPS' }, jql: /^project = "OPS"/ },
    { payload: { confluenceSpace: 'DOCS' }, jql: /^project = "SEC"/ },
  ];
  for (const { payload, jql } of cases) {
    const user = site(world);
    const out = await build(never('the app client'), user).listControlStatus(payload);
    assert.match(out.note, /that you can open/);
    assert.ok(user.calls.some((c) => jql.test(c)));
  }
  // Naming the defaults is the same as leaving them out.
  const out = await build(site(world), never('the user client')).listControlStatus({ jiraProject: 'sec', confluenceSpace: 'comp' });
  assert.equal(out.jiraProject, 'SEC');
  assert.equal(out.note, undefined);
});

test('a project the person cannot open says so and shows nothing from it', async () => {
  const out = await safe((p) => build(site({ projects: ['HR'], evidenceIn: ['HR'] }), site({ spaces: ['COMP'] })).getStatus(p))({ jiraProject: 'HR' });
  assert.deepEqual(out, { error: "Jira project HR was not found, or you can't open it.", setupNeeded: true });
});

test('keys that could break out of the query are refused before any call', async () => {
  const app = build(never('the app client'), never('the user client'));
  for (const payload of [
    { jiraProject: 'SEC" OR project = "HR' },
    { jiraProject: 'My Project' },
    { confluenceSpace: 'COMP" OR space = "HR' },
    { confluenceSpace: 'A\\' },
  ]) {
    const out = await safe((p) => app.listControlStatus(p))(payload);
    assert.match(out.error, /is not a (Jira project|Confluence space) key/, JSON.stringify(payload));
  }
});

test('a project with no labelled evidence says which labels to add', async () => {
  const user = site({ projects: ['OPS'], spaces: ['DOCS'] });
  const out = await build(never('the app client'), user).getStatus({ jiraProject: 'OPS', confluenceSpace: 'DOCS' });
  assert.match(out.nothingLabelled, /Label tickets with: access-review, .*Label pages with: .*policy/);
  assert.equal(out.results.length, 10);
});

test('the picker lists what the person can open, across pages, without personal spaces', async () => {
  const user = site({ projects: ['SEC', 'OPS', 'APP', 'WEB', 'HR'], spaces: ['COMP', '~123', 'DOCS', 'ENG', '~456'] });
  const out = await build(never('the app client'), user).getChoices();
  assert.deepEqual(out.projects.map((p) => p.key), ['APP', 'HR', 'OPS', 'SEC', 'WEB']);
  assert.deepEqual(out.spaces.map((s) => s.key), ['COMP', 'DOCS', 'ENG']);
  assert.deepEqual(out.defaults, { jiraProject: 'SEC', confluenceSpace: 'COMP' });
});

test('one list still works when the other cannot be read', async () => {
  const user = site({ projects: ['SEC'] });
  user.requestConfluence = async () => response(403, {});
  const { error } = console;
  console.error = () => {};
  const out = await build(never('the app client'), user).getChoices();
  console.error = error;
  assert.deepEqual(out.projects, [{ key: 'SEC', name: 'SEC project' }]);
  assert.deepEqual(out.spaces, []);
});

test('the Allow access prompt reaches Forge instead of being swallowed', async () => {
  const consent = Object.assign(new Error('Authentication Required'), { name: 'NEEDS_AUTHENTICATION_ERR' });
  const user = { route, requestJira: async () => { throw consent; }, requestConfluence: async () => { throw consent; } };
  const app = build(never('the app client'), user);
  await assert.rejects(safe((p) => app.getStatus(p))({ jiraProject: 'OPS' }), (e) => e === consent);
  await assert.rejects(safe(() => app.getChoices())(), (e) => e === consent);
});

test('the sample page is marked, has its own title and reads nothing', async () => {
  const user = site({ spaces: ['DOCS'] });
  const out = await build(never('the app client'), user).draftEvidencePage({ useSampleData: true, confluenceSpace: 'DOCS' });
  assert.equal(out.message, 'Created the "Evidence index (sample data)" page in space DOCS.');
  const { body } = user.written[0];
  assert.match(body.body.value, /<strong>Sample data\.<\/strong> This page describes a made-up company/);
  assert.doesNotMatch(body.body.value, /href=/);
  assert.ok(!user.calls.some((c) => c.startsWith('jira')));
});

test('another project gets its own page and never replaces the main one', async () => {
  const user = site({ projects: ['OPS'], spaces: ['COMP'], evidenceIn: ['OPS', 'COMP'] });
  const out = await build(never('the app client'), user).draftEvidencePage({ jiraProject: 'OPS' });
  assert.equal(user.written[0].body.title, 'Evidence index: OPS');
  assert.doesNotMatch(user.written[0].body.body.value, /Sample data/);
  assert.equal(out.page.created, true);
});

test('a page the app did not write is left alone', async () => {
  const page = { id: '7', title: 'Evidence index', version: { number: 3 }, body: { storage: { value: '<p>Our own notes</p>' } } };
  const client = site({ projects: ['SEC'], spaces: ['COMP'], evidenceIn: ['SEC', 'COMP'], page });
  const out = await safe((p) => build(client, never('the user client')).draftEvidencePage(p))({});
  assert.match(out.error, /this app didn't create, so it was left alone/);
  assert.equal(client.written.length, 0);
});

test('the app recognises the page it wrote itself', async () => {
  const first = site({ projects: ['SEC'], spaces: ['COMP'], evidenceIn: ['SEC', 'COMP'] });
  await build(first, never('the user client')).draftEvidencePage({});
  const page = { id: '7', title: 'Evidence index', version: { number: 1 }, body: { storage: { value: first.written[0].body.body.value } } };
  const second = site({ projects: ['SEC'], spaces: ['COMP'], evidenceIn: ['SEC', 'COMP'], page });
  await build(second, never('the user client')).draftEvidencePage({});
  assert.equal(second.written[0].method, 'PUT');
  assert.equal(second.written[0].body.version.number, 2);
});
