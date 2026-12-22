'use strict';

// Built-in sample evidence, so the app can be tried straight after installing.
// It turns sample-data/*.json into the shapes the Jira and Confluence APIs
// return and runs them through the real normalisers and rules. Dates are
// counted back from today, so the sample gives the same result on any day.

const jiraData = require('../sample-data/jira-issues.json');
const confData = require('../sample-data/confluence-pages.json');
const { addDays } = require('./lib/dates');
const { normalizeJiraIssue, normalizeConfluencePage } = require('./lib/normalize');

function adf(lines) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  };
}

/** The sample tickets as Jira would return them on a site seeded on `today`. */
function rawIssues(today, projectKey = jiraData.project_key) {
  return jiraData.issues.map((item, i) => {
    const evidence = addDays(today, -item.days_ago);
    const seededAt = `${today}T09:00:00.000+0000`;
    return {
      key: `${projectKey}-${i + 1}`,
      fields: {
        summary: item.summary,
        labels: item.labels,
        duedate: evidence,
        created: seededAt,
        resolutiondate: item.done ? seededAt : null,
        status: item.done
          ? { name: 'Done', statusCategory: { key: 'done' } }
          : { name: 'To Do', statusCategory: { key: 'new' } },
        priority: { name: item.priority || 'Medium' },
        description: adf([...item.body, `Evidence date: ${evidence}`]),
      },
    };
  });
}

/** The sample pages as Confluence would return them on a site seeded on `today`. */
function rawPages(today) {
  return confData.pages.map((page, i) => ({
    id: String(1000 + i),
    type: 'page',
    title: page.title,
    body: { storage: { value: page.body.replace('{date}', addDays(today, -page.days_ago)), representation: 'storage' } },
    version: { number: 1, when: `${today}T09:05:00.000Z` },
    metadata: { labels: { results: page.labels.map((name) => ({ prefix: 'global', name })) } },
    _links: { webui: `/spaces/${confData.space_key}/pages/${1000 + i}` },
  }));
}

/**
 * Evidence for the sample mode. Nothing has a link, and the names don't look
 * like Jira keys: Rovo turns anything shaped like DEMO-10 into a link to a
 * ticket that isn't there.
 */
function sampleEvidence(today) {
  const named = (kind) => (item, i) => ({ ...item, key: `Sample ${kind} ${i + 1}`, url: null });
  return {
    issues: rawIssues(today).map((r) => normalizeJiraIssue(r)).map(named('ticket')),
    pages: rawPages(today).map((r) => normalizeConfluencePage(r)).map(named('page')),
  };
}

module.exports = { sampleEvidence, rawIssues, rawPages };
