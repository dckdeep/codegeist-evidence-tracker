'use strict';

// Builds raw API-shaped Jira issues and Confluence pages from sample-data/*.json
// the way seed.py would create them on a site seeded on `today`, then runs
// them through the real normalisers.

const path = require('path');
const { addDays } = require('../src/lib/dates');
const { normalizeJiraIssue, normalizeConfluencePage } = require('../src/lib/normalize');

const SAMPLE = path.join(__dirname, '..', 'sample-data');
const jiraData = require(path.join(SAMPLE, 'jira-issues.json'));
const confData = require(path.join(SAMPLE, 'confluence-pages.json'));

function adf(lines) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  };
}

function rawIssues(today) {
  return jiraData.issues.map((item, i) => {
    const evidence = addDays(today, -item.days_ago);
    const seededAt = `${today}T09:00:00.000+0000`;
    return {
      key: `${jiraData.project_key}-${i + 1}`,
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

const SITE = 'https://lumenpath-demo.atlassian.net';

function sampleEvidence(today) {
  return {
    issues: rawIssues(today).map((r) => normalizeJiraIssue(r, SITE)),
    pages: rawPages(today).map((r) => normalizeConfluencePage(r, `${SITE}/wiki`)),
  };
}

module.exports = { sampleEvidence, rawIssues, rawPages, SITE };
