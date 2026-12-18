'use strict';

// What the Rovo actions and the status page do, given an API client.
// index.js wires this to @forge/api; the tests give it a stub.

const controlsDoc = require('../controls.json');
const { evaluateAll, labelsFor } = require('./rules/evaluate');
const { evidencePageStorage, statusForAgent, explanationForAgent } = require('./rules/report');
const { fetchEvidence } = require('./atlassian/fetch');
const { upsertEvidencePage } = require('./atlassian/evidencePage');
const { todayUtc } = require('./lib/dates');

function settings(env = process.env) {
  return {
    projectKey: env.JIRA_PROJECT_KEY || 'SEC',
    spaceKey: env.CONFLUENCE_SPACE_KEY || 'COMP',
    pageTitle: env.EVIDENCE_PAGE_TITLE || 'Evidence index',
  };
}

/** Rovo passes action inputs at the top level of the payload; accept `inputs` too. */
function input(payload, name) {
  if (!payload) return undefined;
  if (payload[name] !== undefined) return payload[name];
  return payload.inputs ? payload.inputs[name] : undefined;
}

function parseIds(value) {
  if (!value) return [];
  return String(value).split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
}

function knownIds() {
  return controlsDoc.controls.map((c) => c.id);
}

function createApp(api, { env = process.env, today = todayUtc } = {}) {
  const cfg = settings(env);

  async function runCheck(controlIds) {
    const evidence = await fetchEvidence(api, {
      projectKey: cfg.projectKey,
      spaceKey: cfg.spaceKey,
      labels: labelsFor(controlsDoc),
    });
    return evaluateAll(controlsDoc, evidence, { today: today(), controlIds });
  }

  async function listControlStatus(payload) {
    const ids = parseIds(input(payload, 'controlIds'));
    const unknown = ids.filter((id) => !knownIds().includes(id));
    if (unknown.length) {
      return { error: `Unknown control ID: ${unknown.join(', ')}. Known controls: ${knownIds().join(', ')}.` };
    }
    const report = await runCheck(ids);
    return { jiraProject: cfg.projectKey, confluenceSpace: cfg.spaceKey, ...statusForAgent(report) };
  }

  async function explainGap(payload) {
    const id = parseIds(input(payload, 'controlId'))[0];
    if (!id) return { error: `Say which control to explain. Known controls: ${knownIds().join(', ')}.` };
    if (!knownIds().includes(id)) {
      return { error: `Unknown control ID: ${id}. Known controls: ${knownIds().join(', ')}.` };
    }
    const report = await runCheck([id]);
    return explanationForAgent(report.results[0]);
  }

  async function draftEvidencePage() {
    const report = await runCheck([]);
    const page = await upsertEvidencePage(api, {
      spaceKey: cfg.spaceKey,
      title: cfg.pageTitle,
      storage: evidencePageStorage(report, { generatedAt: report.today }),
    });
    return {
      page,
      message: `${page.created ? 'Created' : 'Updated'} the "${page.title}" page in space ${cfg.spaceKey}.`,
      counts: report.counts,
    };
  }

  /** Full report for the status page. */
  async function getStatus() {
    const report = await runCheck([]);
    return { jiraProject: cfg.projectKey, confluenceSpace: cfg.spaceKey, ...report };
  }

  return { listControlStatus, explainGap, draftEvidencePage, getStatus, settings: cfg };
}

/** Run an action and turn a thrown error into something the agent can say. */
function safe(fn) {
  return async (payload) => {
    try {
      return await fn(payload);
    } catch (err) {
      console.error(err);
      return { error: `The check could not finish: ${err.message}` };
    }
  };
}

module.exports = { createApp, safe, settings, parseIds };
