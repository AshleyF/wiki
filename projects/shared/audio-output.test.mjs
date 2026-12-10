import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaPlaybackRecovery, requestMediaPlaybackSession } from './audio-output.js';

test('after backgrounding, the next Play reasserts the session and replaces each stale audio graph', () => {
  const page = new EventTarget();
  page.hidden = false;
  const recovery = createMediaPlaybackRecovery(page);
  const writes = [];
  const navigator = { audioSession: {
    get type() { return writes.at(-1) ?? 'auto'; },
    set type(value) { writes.push(value); }
  } };
  const closed = [];
  const create = () => ({
    state: 'running',
    async close() { closed.push(this); this.state = 'closed'; }
  });
  recovery.request(navigator);
  const drums = recovery.context(null, create);
  const piano = recovery.context(null, create);
  assert.equal(recovery.context(drums, create), drums);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(writes, ['playback']);
  assert.deepEqual(closed, []);

  recovery.request(navigator);
  const replacement = recovery.context(drums, create);
  assert.notEqual(replacement, drums);
  assert.notEqual(recovery.context(piano, create), piano);
  assert.equal(recovery.context(replacement, create), replacement);
  recovery.request(navigator);
  assert.deepEqual(writes, ['playback', 'auto', 'playback']);
  assert.deepEqual(closed, [drums, piano]);
});

test('pagehide also invalidates the context for a restored history entry', () => {
  const window = new EventTarget();
  const recovery = createMediaPlaybackRecovery(new EventTarget(), window);
  const create = () => ({ state: 'running', close: async () => {} });
  const context = recovery.context(null, create);
  window.dispatchEvent(new Event('pagehide'));
  assert.notEqual(recovery.context(context, create), context);
});

test('requests media playback on browsers with an audio session', () => {
  const audioSession = { type: 'auto' };
  requestMediaPlaybackSession({ audioSession });
  assert.equal(audioSession.type, 'playback');
});

test('does not rewrite an already configured playback session', () => {
  let writes = 0;
  requestMediaPlaybackSession({ audioSession: {
    get type() { return 'playback'; },
    set type(value) { writes++; }
  } });
  assert.equal(writes, 0);
});

test('unsupported browsers and rejected playback hints do not break audio', () => {
  assert.doesNotThrow(() => requestMediaPlaybackSession({}));
  assert.doesNotThrow(() => requestMediaPlaybackSession({ audioSession: {
    set type(value) { throw new Error('Unavailable'); }
  } }));
});
