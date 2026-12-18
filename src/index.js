'use strict';

// Forge entry points: the three Rovo actions and the status page resolver.
// The app reads and writes as itself (asApp), so the agent gives the same
// answer whoever asks, and the evidence page is written by the app.

const { asApp, route } = require('@forge/api');
const Resolver = require('@forge/resolver').default;
const { createApp, safe } = require('./app');

function app() {
  const client = asApp();
  return createApp({
    requestJira: (path, options) => client.requestJira(path, options),
    requestConfluence: (path, options) => client.requestConfluence(path, options),
    route,
  });
}

exports.listControlStatus = safe((payload) => app().listControlStatus(payload));
exports.explainGap = safe((payload) => app().explainGap(payload));
exports.draftEvidencePage = safe((payload) => app().draftEvidencePage(payload));

const resolver = new Resolver();
resolver.define('getStatus', () => safe(() => app().getStatus())());
resolver.define('publishEvidencePage', () => safe(() => app().draftEvidencePage())());
exports.resolverHandler = resolver.getDefinitions();
