import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { availableScopes, isInScope, scopeBases, scopeWatchPattern } from '../../src/core/scope';
import type { ScopeKind } from '../../src/shared/protocol';
import type { FeatureViewWorld } from '../support/world';

Given('the workspace folder {string}', function (this: FeatureViewWorld, uri: string) {
  this.workspaceRoots.push(uri);
});

When('the graph is anchored at {string}', function (this: FeatureViewWorld, uri: string) {
  this.bases = scopeBases(uri, this.workspaceRoots);
});

Then(/^"(.*)" is (not )?in the (file|folder|workspace) scope$/, function (this: FeatureViewWorld, uri: string, not: string | undefined, scope: ScopeKind) {
  assert.equal(isInScope(uri, scope, this.requireBases()), !not);
});

Then('the workspace scope is {string}', function (this: FeatureViewWorld, uri: string) {
  assert.equal(this.requireBases().workspace, uri);
});

Then('the scopes on offer are {string}', function (this: FeatureViewWorld, list: string) {
  assert.deepEqual(availableScopes(this.requireBases()), list.split(',').map((scope) => scope.trim()));
});

Then('the folder scope is watched for changes at {string}', function (this: FeatureViewWorld, base: string) {
  assert.deepEqual(scopeWatchPattern('folder', this.requireBases()), { base, pattern: '**/*.feature' });
});

Then('the folder scope needs no watcher of its own', function (this: FeatureViewWorld) {
  assert.equal(scopeWatchPattern('folder', this.requireBases()), undefined);
});
