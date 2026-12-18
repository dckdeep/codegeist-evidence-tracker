'use strict';

// Checks the wiring in manifest.yml without the Forge CLI: every tool and
// action leads to a handler that src/index.js exports, and the descriptions
// that MCP clients read stay in step with controls.json.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const controls = require('../controls.json');

const manifest = YAML.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.yml'), 'utf8'));
const { modules } = manifest;
const actions = Object.fromEntries(modules.action.map((a) => [a.key, a]));
const functions = Object.fromEntries(modules.function.map((f) => [f.key, f]));
const ids = controls.controls.map((c) => c.id);

test('the MCP server exposes every action the agent uses', () => {
  const [mcp] = modules['rovo:mcp'];
  const [agent] = modules['rovo:agent'];
  assert.ok(mcp.name.length <= 30);
  assert.deepEqual([...mcp.tools].sort(), [...agent.actions].sort());
  for (const tool of mcp.tools) assert.ok(actions[tool], `${tool} is not an action`);
});

test('every action leads to a handler that src/index.js exports', () => {
  const index = require('../src/index');
  for (const action of modules.action) {
    const fn = functions[action.function];
    assert.ok(fn, `${action.key}: no function ${action.function}`);
    const [file, name] = fn.handler.split('.');
    assert.equal(file, 'index');
    assert.equal(typeof index[name], 'function', `${action.key}: index.${name} is not exported`);
  }
  assert.equal(typeof index.resolverHandler, 'function');
});

test('tool descriptions make sense without the agent prompt', () => {
  for (const action of modules.action) {
    assert.ok(action.description.length <= 255, `${action.key} description is too long`);
  }
  // explain-gap names every control, so an MCP client can pick a valid ID.
  for (const id of ids) {
    assert.ok(actions['explain-gap'].description.includes(id), `explain-gap description misses ${id}`);
    assert.ok(actions['explain-gap'].inputs.controlId.description.includes(id), `controlId input misses ${id}`);
  }
  assert.match(actions['list-control-status'].description, new RegExp(`\\b${ids.length} SOC 2`));
  assert.match(actions['list-control-status'].description, new RegExp(`${ids[0]} to ${ids[ids.length - 1]}`));
  assert.match(actions['draft-evidence-page'].description, /Writes to Confluence/);
});
