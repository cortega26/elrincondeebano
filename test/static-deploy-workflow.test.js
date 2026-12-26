'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflowPath = path.join(__dirname, '..', '.github', 'workflows', 'static.yml');
const workflow = fs.readFileSync(workflowPath, 'utf8');

test('static deploy workflow restores preflight hash-gate state before builds', () => {
  assert.match(
    workflow,
    /Restore preflight hash-gate state[\s\S]*path: reports\/preflight-hashes[\s\S]*Build storefront/,
    'expected deploy build to restore reports/preflight-hashes before npm run build'
  );
  assert.match(
    workflow,
    /hashFiles\('package-lock\.json'[^)]*data\/category_registry\.json[^)]*assets\/images\/og\/categories\/\*\*'\)/,
    'expected preflight cache key to cover category registry and OG assets'
  );
});

test('static deploy workflow gates Pages publish behind the browser canary', () => {
  const buildIndex = workflow.indexOf('- name: Build storefront');
  const setupPlaywrightIndex = workflow.indexOf(
    '- uses: ./.github/actions/setup-playwright',
    buildIndex
  );
  const canaryIndex = workflow.indexOf(
    '- name: Run blocking browser canary against the shipped artifact',
    buildIndex
  );
  const deployIndex = workflow.indexOf('- name: Deploy to GitHub Pages', buildIndex);

  assert.notEqual(buildIndex, -1, 'expected deploy workflow to build the storefront');
  assert.notEqual(setupPlaywrightIndex, -1, 'expected deploy workflow to set up Playwright');
  assert.notEqual(canaryIndex, -1, 'expected deploy workflow to run the blocking browser canary');
  assert.notEqual(deployIndex, -1, 'expected deploy workflow to publish to Pages');
  assert.ok(setupPlaywrightIndex > buildIndex, 'Playwright setup should happen after the build');
  assert.ok(canaryIndex > setupPlaywrightIndex, 'browser canary should run after Playwright setup');
  assert.ok(deployIndex > canaryIndex, 'Pages deploy should happen only after the browser canary');
  assert.match(
    workflow,
    /PLAYWRIGHT_SKIP_BUILD: '1'[\s\S]*deploy-canary\.spec\.ts/,
    'expected the blocking browser canary to reuse the built artifact'
  );
});

test('static deploy workflow requires explicit manual confirmation on main and does not accept deploy_ref overrides', () => {
  assert.match(
    workflow,
    /confirm_production_deploy:[\s\S]*DEPLOY/,
    'expected workflow_dispatch to require explicit production confirmation'
  );
  assert.match(
    workflow,
    /reject-invalid-dispatch:[\s\S]*refs\/heads\/main[\s\S]*confirm_production_deploy != 'DEPLOY'/,
    'expected invalid manual dispatches to fail closed'
  );
  assert.doesNotMatch(
    workflow,
    /deploy_ref:/,
    'expected static deploy workflow to stop accepting arbitrary ref overrides'
  );
});
