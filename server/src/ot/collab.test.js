import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_STEPS_PER_DOC,
  initCollabState,
  getCollabState,
  addSteps,
  updateCheckpoint,
  getStepsSince,
  getFullSyncState,
  resetDocument,
  evictDocument,
  scheduleEviction,
  cancelEviction
} from './collab.js';

describe('collab step sequencer', () => {
  const docId = 'doc-test-1';

  beforeEach(() => {
    evictDocument(docId);
  });

  it('initializes with baseHtml once and preserves state on subsequent calls', () => {
    const s1 = initCollabState(docId, '<p>Initial</p>');
    assert.equal(s1.baseHtml, '<p>Initial</p>');
    assert.equal(s1.version, 0);
    assert.equal(s1.baseVersion, 0);

    const s2 = initCollabState(docId, '<p>Should not overwrite</p>');
    assert.equal(s2.baseHtml, '<p>Initial</p>');
  });

  it('sequences step batches with monotonic versions and replays slices accurately', () => {
    initCollabState(docId, '<p>Start</p>');

    const v1 = addSteps(docId, [{ stepType: 'replace', from: 1, to: 1 }], 'client-a');
    assert.equal(v1, 1);

    const v2 = addSteps(
      docId,
      [{ stepType: 'replace', from: 2, to: 2 }, { stepType: 'addMark', from: 1, to: 3 }],
      'client-b'
    );
    assert.equal(v2, 3);

    const catchUpFrom1 = getStepsSince(docId, 1);
    assert.equal(catchUpFrom1.needsFullSync, false);
    assert.equal(catchUpFrom1.currentVersion, 3);
    assert.equal(catchUpFrom1.steps.length, 2);
    assert.deepEqual(catchUpFrom1.clientIDs, ['client-b', 'client-b']);

    const fullSync = getFullSyncState(docId);
    assert.equal(fullSync.baseHtml, '<p>Start</p>');
    assert.equal(fullSync.version, 3);
    assert.equal(fullSync.steps.length, 3);
  });

  it('prunes buffer beyond MAX_STEPS_PER_DOC and flags needsFullSync for stale clients', () => {
    initCollabState(docId, '<p></p>');

    const total = MAX_STEPS_PER_DOC + 25;
    for (let i = 0; i < total; i++) {
      addSteps(docId, [{ stepType: 'replace', i }], 'client-a');
    }

    const state = getCollabState(docId);
    assert.equal(state.version, total);
    assert.equal(state.baseVersion, 25);
    assert.equal(state.steps.length, MAX_STEPS_PER_DOC);

    // Client stuck at version 10 is behind baseVersion (25)
    const staleSync = getStepsSince(docId, 10);
    assert.equal(staleSync.needsFullSync, true);
    assert.equal(staleSync.steps.length, 0);

    // Client at version 25 can still catch up incrementally
    const validSync = getStepsSince(docId, 25);
    assert.equal(validSync.needsFullSync, false);
    assert.equal(validSync.steps.length, MAX_STEPS_PER_DOC);
  });

  it('advances baseHtml and trims old steps on checkpoint', () => {
    initCollabState(docId, '<p>Hello</p>');
    addSteps(docId, [{ stepType: 'replace', a: 1 }, { stepType: 'replace', a: 2 }], 'client-a');
    addSteps(docId, [{ stepType: 'replace', a: 3 }], 'client-b');

    const ok = updateCheckpoint(docId, '<p>Hello World</p>', 2);
    assert.equal(ok, true);

    const full = getFullSyncState(docId);
    assert.equal(full.baseHtml, '<p>Hello World</p>');
    assert.equal(full.baseVersion, 2);
    assert.equal(full.version, 3);
    assert.equal(full.steps.length, 1);
    assert.deepEqual(full.clientIDs, ['client-b']);

    // Out-of-bounds checkpoints should be rejected safely
    assert.equal(updateCheckpoint(docId, '<p>Bad</p>', 1), false);
    assert.equal(updateCheckpoint(docId, '<p>Bad</p>', 99), false);
  });

  it('resets version and steps on document restore', () => {
    initCollabState(docId, '<p>Old</p>');
    addSteps(docId, [{ stepType: 'replace' }], 'client-a');

    const reset = resetDocument(docId, '<p>Restored</p>');
    assert.equal(reset.baseHtml, '<p>Restored</p>');
    assert.equal(reset.baseVersion, 0);
    assert.equal(reset.version, 0);
    assert.equal(reset.steps.length, 0);
  });

  it('schedules and cancels eviction timers cleanly', async () => {
    initCollabState(docId, '<p>Temp</p>');
    addSteps(docId, [{ stepType: 'replace' }], 'client-a');

    let evicted = false;
    scheduleEviction(docId, 20, () => { evicted = true; });
    cancelEviction(docId);

    await new Promise(r => setTimeout(r, 40));
    assert.equal(evicted, false);
    assert.equal(getCollabState(docId).version, 1);
  });
});
