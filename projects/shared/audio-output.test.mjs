import test from 'node:test';
import assert from 'node:assert/strict';
import { requestMediaPlaybackSession } from './audio-output.js';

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
