'use strict';

// What the Rovo actions and the status page do, given an API client.
// index.js wires this to @forge/api; the tests give it a stub.

const controlsDoc = require('../controls.json');
const { evaluateAll, labelsFor } = require('./rules/evaluate');
const { evidencePageStorage, statusForAgent, explanationForAgent } = require('./rules/report');
const { fetchEvidence } = require('./atlassian/fetch');
const { listChoices } = require('./atlassian/choices');
const { upsertEvidencePage } = require('./atlassian/evidencePage');
const { sampleEvidence } = require('./sample');
const { FriendlyError, isConsentError } = require('./lib/errors');
const { todayUtc } = require('./lib/dates');

const SAMPLE_NOTE = 'This is built-in sample data for a made-up company, Lumenpath Labs. None of it comes from your site.';
const SAMPLE_LINKS_NOTE = 'These tickets and pages do not exist on this site and have no links. Write their names as plain text and do not build URLs for them.';
const AS_USER_NOTE = 'Only the tickets and pages that you can open are included.';

// Keys are placed inside JQL and CQL, so accept nothing that could end the quoted string.
const PROJECT_KEY = /^[A-Za-z][A-Za-z0-9_]{0,254}$/;
const SPACE_KEY = /^~?[A-Za-z0-9_.:-]{1,255}$/;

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

/** An agent may send a boolean as text. */
function parseFlag(value) {
  return value === true || /^(true|yes|1)$/i.test(String(value === undefined ? '' : value).trim());
}

/** The key a person chose, or the default when they chose nothing (or the default itself). */
function parseKey(value, fallback, pattern, what) {
  const key = String(value === undefined || value === null ? '' : value).trim();
  if (!key || key.toLowerCase() === fallback.toLowerCase()) return fallback;
  if (!pattern.test(key)) {
    throw new FriendlyError(`"${key.slice(0, 40)}" is not a ${what} key. Use the short key, such as ${fallback}, not the name.`);
  }
  return key;
}

function knownIds() {
  return controlsDoc.controls.map((c) => c.id);
}

/**
 * @param api     client for the default project and space. It reads as the app.
 * @param userApi returns a client that reads as the person asking. Any other
 *                project or space goes through it, so nobody can use the app
 *                to look into a project they can't open themselves.
 */
function createApp(api, { env = process.env, today = todayUtc, userApi } = {}) {
  const cfg = settings(env);

  /** What to check, and with whose permissions. */
  function target(payload) {
    const sampleData = parseFlag(input(payload, 'useSampleData'));
    const chosenProject = parseKey(input(payload, 'jiraProject'), cfg.projectKey, PROJECT_KEY, 'Jira project');
    const projectKey = chosenProject === cfg.projectKey ? chosenProject : chosenProject.toUpperCase();
    const spaceKey = parseKey(input(payload, 'confluenceSpace'), cfg.spaceKey, SPACE_KEY, 'Confluence space');
    // The sample touches the site only when its page is written, so only the space counts.
    const isDefault = spaceKey === cfg.spaceKey && (sampleData || projectKey === cfg.projectKey);
    return { sampleData, projectKey, spaceKey, isDefault, client: () => (isDefault ? api : userApi()) };
  }

  async function runCheck(t, controlIds) {
    const labels = labelsFor(controlsDoc);
    const day = today();
    const evidence = t.sampleData
      ? sampleEvidence(day)
      : await fetchEvidence(t.client(), { projectKey: t.projectKey, spaceKey: t.spaceKey, labels });
    const report = evaluateAll(controlsDoc, evidence, { today: day, controlIds });

    const about = t.sampleData
      ? { sampleData: true, note: SAMPLE_NOTE }
      : { jiraProject: t.projectKey, confluenceSpace: t.spaceKey };
    if (!t.sampleData && !t.isDefault) about.note = AS_USER_NOTE;
    if (!evidence.issues.length && !evidence.pages.length) {
      about.nothingLabelled = `Nothing in Jira project ${t.projectKey} or Confluence space ${t.spaceKey} has the labels this check looks for, `
        + 'so the results below only show what is missing. '
        + `Label tickets with: ${labels.jira.join(', ')}. Label pages with: ${labels.confluence.join(', ')}.`;
    }
    return { report, about };
  }

  /** Extra guidance for agents, which the status page has no use for. */
  function forAgent(about) {
    return about.sampleData ? { ...about, links: SAMPLE_LINKS_NOTE } : about;
  }

  async function listControlStatus(payload) {
    const ids = parseIds(input(payload, 'controlIds'));
    const unknown = ids.filter((id) => !knownIds().includes(id));
    if (unknown.length) {
      return { error: `Unknown control ID: ${unknown.join(', ')}. Known controls: ${knownIds().join(', ')}.` };
    }
    const { report, about } = await runCheck(target(payload), ids);
    return { ...forAgent(about), ...statusForAgent(report) };
  }

  async function explainGap(payload) {
    const id = parseIds(input(payload, 'controlId'))[0];
    if (!id) return { error: `Say which control to explain. Known controls: ${knownIds().join(', ')}.` };
    if (!knownIds().includes(id)) {
      return { error: `Unknown control ID: ${id}. Known controls: ${knownIds().join(', ')}.` };
    }
    const { report, about } = await runCheck(target(payload), [id]);
    return { ...forAgent(about), ...explanationForAgent(report.results[0]) };
  }

  /** The sample and other projects get their own page, so they never replace the main one. */
  function pageTitle(t) {
    if (t.sampleData) return `${cfg.pageTitle} (sample data)`;
    return t.projectKey === cfg.projectKey ? cfg.pageTitle : `${cfg.pageTitle}: ${t.projectKey}`;
  }

  async function draftEvidencePage(payload) {
    const t = target(payload);
    const { report, about } = await runCheck(t, []);
    const page = await upsertEvidencePage(t.client(), {
      spaceKey: t.spaceKey,
      title: pageTitle(t),
      storage: evidencePageStorage(report, { generatedAt: report.today, sampleData: t.sampleData }),
    });
    return {
      ...about,
      page,
      message: `${page.created ? 'Created' : 'Updated'} the "${page.title}" page in space ${t.spaceKey}.`,
      counts: report.counts,
    };
  }

  /** Full report for the status page. */
  async function getStatus(payload) {
    const { report, about } = await runCheck(target(payload), []);
    return { ...about, ...report };
  }

  /** Projects and spaces for the picker: only the ones this person can open. */
  async function getChoices() {
    return { ...(await listChoices(userApi())), defaults: { jiraProject: cfg.projectKey, confluenceSpace: cfg.spaceKey } };
  }

  return { listControlStatus, explainGap, draftEvidencePage, getStatus, getChoices, settings: cfg };
}

/** Run an action and turn a thrown error into something the agent can say. */
function safe(fn) {
  return async (payload) => {
    try {
      return await fn(payload);
    } catch (err) {
      if (isConsentError(err)) throw err;
      if (err instanceof FriendlyError) return { error: err.message, setupNeeded: err.setupNeeded };
      console.error(err);
      return { error: `The check could not finish: ${err.message}` };
    }
  };
}

module.exports = { createApp, safe, settings, parseIds };
