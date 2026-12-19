'use strict';

// Forge entry points: the three Rovo actions and the status page resolver.
// By default the app reads and writes as the person asking (asUser), so
// nobody sees tickets or pages they can't open. Set the READ_AS variable to
// "app" to read and write as the app instead (see README, "Who the app reads as").

const { asApp, asUser, route } = require('@forge/api');
const Resolver = require('@forge/resolver').default;
const { createApp, safe, settings, clientFor } = require('./app');

function app() {
  const client = clientFor(settings().readAs, { asApp, asUser });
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
