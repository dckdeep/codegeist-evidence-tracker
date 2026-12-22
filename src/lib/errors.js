'use strict';

/**
 * An expected problem with a message that is ready to show to a person.
 * `setupNeeded` means the check has nowhere to look yet: the page then offers
 * the sample data and the project picker, and the agent offers the same.
 */
class FriendlyError extends Error {
  constructor(message, { setupNeeded = false } = {}) {
    super(message);
    this.name = 'FriendlyError';
    this.setupNeeded = setupNeeded;
  }
}

/** A Jira or Confluence response that was not 2xx. */
class HttpStatusError extends Error {
  constructor(what, status, detail) {
    super(`${what} failed with HTTP ${status}${detail ? `: ${detail}` : ''}`);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}

// Forge throws this when the person has not yet allowed the app to act for
// them. It must reach the platform, which then shows the "Allow access" prompt.
function isConsentError(err) {
  return Boolean(err) && err.name === 'NEEDS_AUTHENTICATION_ERR';
}

async function readJson(res, what) {
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch (e) { /* ignore */ }
    throw new HttpStatusError(what, res.status, detail);
  }
  return res.json();
}

module.exports = { FriendlyError, HttpStatusError, isConsentError, readJson };
