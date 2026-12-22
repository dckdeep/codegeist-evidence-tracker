'use strict';

// The sample tickets and pages, as the APIs would return them on a site that
// seed.py filled on `today`, and the same after the real normalisers.

const { rawIssues, rawPages } = require('../src/sample');
const { normalizeJiraIssue, normalizeConfluencePage } = require('../src/lib/normalize');

const SITE = 'https://lumenpath-demo.atlassian.net';

function sampleEvidence(today) {
  return {
    issues: rawIssues(today).map((r) => normalizeJiraIssue(r, SITE)),
    pages: rawPages(today).map((r) => normalizeConfluencePage(r, `${SITE}/wiki`)),
  };
}

module.exports = { sampleEvidence, rawIssues, rawPages, SITE };
