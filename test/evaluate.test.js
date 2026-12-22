'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const controls = require('../controls.json');
const { evaluateAll, evaluateControl, labelsFor } = require('../src/rules/evaluate');
const { normalizeJiraIssue, normalizeConfluencePage } = require('../src/lib/normalize');
const { sampleEvidence, rawIssues, rawPages } = require('./fixtures');

const TODAY = '2026-12-18';

function byId(report) {
  return Object.fromEntries(report.results.map((r) => [r.id, r]));
}

function control(id) {
  return controls.controls.find((c) => c.id === id);
}

test('sample data gives 5 passes and 5 gaps', () => {
  const report = evaluateAll(controls, sampleEvidence(TODAY), { today: TODAY });
  const results = byId(report);
  assert.deepEqual(report.counts, { Pass: 5, Partial: 0, Gap: 5 });
  for (const id of ['AC-02', 'AC-03', 'BK-01', 'TR-01', 'PL-01']) {
    assert.equal(results[id].status, 'Pass', `${id}: ${results[id].summary}`);
  }
  for (const id of ['AC-01', 'CM-01', 'IR-01', 'VM-01', 'VR-01']) {
    assert.equal(results[id].status, 'Gap', `${id} should be a gap`);
  }
});

test('the result does not depend on which day the data was seeded', () => {
  for (const day of ['2027-01-04', '2027-03-31', '2028-02-29']) {
    const report = evaluateAll(controls, sampleEvidence(day), { today: day });
    assert.deepEqual(report.counts, { Pass: 5, Partial: 0, Gap: 5 }, day);
  }
});

test('each gap names the right evidence', () => {
  const r = byId(evaluateAll(controls, sampleEvidence(TODAY), { today: TODAY }));
  const gaps = (id) => r[id].findings.filter((f) => f.severity === 'gap').map((f) => f.message);

  assert.match(gaps('AC-01').join(' '), /130 days old/);
  assert.equal(gaps('CM-01').length, 1);
  assert.match(gaps('CM-01')[0], /Hotfix: raise DB connection pool limit/);
  assert.match(gaps('CM-01')[0], /has no named approver and no test record/);
  assert.equal(gaps('IR-01').length, 1);
  assert.match(gaps('IR-01')[0], /SEV1: checkout errors/);
  assert.equal(gaps('VM-01').length, 1);
  assert.match(gaps('VM-01')[0], /OpenSSL.*Highest.*5 days ago/);
  assert.equal(gaps('VR-01').length, 1);
  assert.match(gaps('VR-01')[0], /Payment gateway/);
});

test('the SEV2 incident is matched to its postmortem page', () => {
  const r = byId(evaluateAll(controls, sampleEvidence(TODAY), { today: TODAY }));
  const info = r['IR-01'].findings.filter((f) => f.severity === 'info');
  assert.equal(info.length, 1);
  assert.match(info[0].message, /Postmortem: delayed email notifications.*4 days after resolution/);
  assert.ok(r['IR-01'].evidence.some((e) => e.source === 'confluence'));
});

test('evidence links point at the site', () => {
  const r = byId(evaluateAll(controls, sampleEvidence(TODAY), { today: TODAY }));
  const jira = r['CM-01'].evidence[0];
  assert.match(jira.url, /^https:\/\/lumenpath-demo\.atlassian\.net\/browse\/SEC-\d+$/);
  const page = r['TR-01'].evidence[0];
  assert.match(page.url, /^https:\/\/lumenpath-demo\.atlassian\.net\/wiki\/spaces\/COMP\/pages\/\d+$/);
});

test('controlIds limits the report', () => {
  const report = evaluateAll(controls, sampleEvidence(TODAY), { today: TODAY, controlIds: ['ac-01', 'CM-01'] });
  assert.deepEqual(report.results.map((x) => x.id), ['AC-01', 'CM-01']);
});

test('one stale source out of two is Partial, not Gap', () => {
  const ev = sampleEvidence(TODAY);
  // Make the Jira access review fresh but leave the Confluence record 130 days old.
  ev.issues = ev.issues.map((i) => (i.labels.includes('access-review') ? { ...i, evidenceDate: '2026-12-01' } : i));
  const r = evaluateControl(control('AC-01'), ev, { today: TODAY });
  assert.equal(r.status, 'Partial');
});

test('no evidence at all is a gap with a clear message', () => {
  const r = evaluateControl(control('TR-01'), { issues: [], pages: [] }, { today: TODAY });
  assert.equal(r.status, 'Gap');
  assert.match(r.summary, /No Confluence page labelled "training-record" was found/);
});

test('a leaver ticket open more than 2 days is a gap', () => {
  const ev = sampleEvidence(TODAY);
  ev.issues = ev.issues.map((i) => (i.labels.includes('offboarding')
    ? { ...i, created: '2026-12-01', resolutionDate: '2026-12-05' }
    : i));
  const r = evaluateControl(control('AC-02'), ev, { today: TODAY });
  assert.equal(r.status, 'Gap');
  assert.match(r.summary, /open 4 days; the limit is 2/);
});

test('a recent major incident without a postmortem is only a warning until it is due', () => {
  const ev = sampleEvidence(TODAY);
  ev.issues = ev.issues.map((i) => (i.title.startsWith('SEV1') ? { ...i, evidenceDate: '2026-12-15' } : i));
  const r = evaluateControl(control('IR-01'), ev, { today: TODAY });
  assert.equal(r.status, 'Partial');
  assert.match(r.summary, /due by 2026-12-25/);
});

test('a policy page without an owner fails PL-01', () => {
  const ev = sampleEvidence(TODAY);
  ev.pages = ev.pages.map((p) => (p.title === 'Incident Response Plan' ? { ...p, owner: null } : p));
  const r = evaluateControl(control('PL-01'), ev, { today: TODAY });
  assert.equal(r.status, 'Gap');
  assert.match(r.summary, /Incident Response Plan" has no named owner/);
});

test('labelsFor lists every label the controls query', () => {
  const { jira, confluence } = labelsFor(controls);
  assert.ok(jira.includes('prod-change') && jira.includes('incident'));
  assert.ok(confluence.includes('postmortem') && confluence.includes('policy'));
  assert.ok(!jira.includes('postmortem'));
});

/** The sample as a site returns it when its workflow never sets a resolution. */
function withoutResolutions(seededOn, { movedToDone }) {
  return {
    issues: rawIssues(seededOn).map((raw) => normalizeJiraIssue({
      ...raw,
      fields: {
        ...raw.fields,
        resolutiondate: null,
        statuscategorychangedate: movedToDone ? `${seededOn}T09:30:00.000+0530` : undefined,
      },
    })),
    pages: rawPages(seededOn).map((raw) => normalizeConfluencePage(raw)),
  };
}

test('a done ticket without a resolution date does not look open for longer every day', () => {
  const evidence = withoutResolutions('2026-12-19', { movedToDone: true });
  for (const today of ['2026-12-19', '2026-12-22', '2027-01-10', '2027-01-31']) {
    const report = evaluateAll(controls, evidence, { today });
    assert.equal(byId(report)['AC-02'].status, 'Pass', `${today}: ${byId(report)['AC-02'].summary}`);
    assert.deepEqual(report.counts, { Pass: 5, Partial: 0, Gap: 5 }, today);
  }
});

test('a done ticket with no closing date at all is Partial, because it cannot be checked', () => {
  const evidence = withoutResolutions('2026-12-19', { movedToDone: false });
  const result = byId(evaluateAll(controls, evidence, { today: '2026-12-22' }))['AC-02'];
  assert.equal(result.status, 'Partial');
  assert.match(result.summary, /is done but has no closing date/);
});

test('a leaver ticket that took too long is still a gap when only the move to Done is known', () => {
  const raw = {
    key: 'SEC-9',
    fields: {
      summary: 'Offboard: late', labels: ['offboarding'], created: '2026-12-01T09:00:00.000+0000', resolutiondate: null,
      statuscategorychangedate: '2026-12-06T09:00:00.000+0000', status: { name: 'Done', statusCategory: { key: 'done' } },
    },
  };
  const result = evaluateControl(control('AC-02'), { issues: [normalizeJiraIssue(raw)], pages: [] }, { today: TODAY });
  assert.equal(result.status, 'Gap');
  assert.match(result.summary, /was open 5 days; the limit is 2/);
});

test('an open ticket that moved between columns does not get a closing date', () => {
  const raw = {
    key: 'SEC-10',
    fields: { created: '2026-12-01T09:00:00.000+0000', statuscategorychangedate: '2026-12-02T09:00:00.000+0000', status: { statusCategory: { key: 'indeterminate' } } },
  };
  assert.equal(normalizeJiraIssue(raw).resolutionDate, null);
});
