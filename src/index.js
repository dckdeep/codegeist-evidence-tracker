'use strict';

// Forge entry points: the three Rovo actions and the status page resolver.
// The default project and space are read as the app, so the agent gives the
// same answer whoever asks. Any other project or space is read as the person
// asking, so they only see what they can already open.

const { asApp, asUser, route } = require('@forge/api');
const Resolver = require('@forge/resolver').default;
const { createApp, safe } = require('./app');

function clientOf(methods) {
  return {
    requestJira: (path, options) => methods.requestJira(path, options),
    requestConfluence: (path, options) => methods.requestConfluence(path, options),
    route,
  };
}

function app() {
  return createApp(clientOf(asApp()), { userApi: () => clientOf(asUser()) });
}

exports.listControlStatus = safe((payload) => app().listControlStatus(payload));
exports.explainGap = safe((payload) => app().explainGap(payload));
exports.draftEvidencePage = safe((payload) => app().draftEvidencePage(payload));

const resolver = new Resolver();
resolver.define('getStatus', ({ payload }) => safe((p) => app().getStatus(p))(payload));
resolver.define('getChoices', () => safe(() => app().getChoices())());
resolver.define('publishEvidencePage', ({ payload }) => safe((p) => app().draftEvidencePage(p))(payload));
exports.resolverHandler = resolver.getDefinitions();
