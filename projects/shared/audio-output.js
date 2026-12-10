const outputs = new WeakMap();

// Safari can retain the JS "playback" value after the underlying route was
// interrupted. Reassert the category and rebuild the graph on the next play
// gesture, not on visibilitychange (which cannot unlock audio).
export function createMediaPlaybackRecovery(documentRef = globalThis.document, windowRef = globalThis.window) {
  let generation = 0;
  let requestedGeneration;
  const contextGenerations = new WeakMap();
  const invalidate = () => { generation++; };
  documentRef?.addEventListener('visibilitychange', () => {
    if (documentRef.hidden) invalidate();
  });
  windowRef?.addEventListener('pagehide', invalidate);

  return {
    request(navigatorRef = globalThis.navigator) {
      const reassert = requestedGeneration !== undefined && requestedGeneration !== generation;
      requestedGeneration = generation;
      try {
        const session = navigatorRef?.audioSession;
        if (!session) return;
        if (reassert && session.type === 'playback') session.type = 'auto';
        if (session.type !== 'playback') session.type = 'playback';
      } catch {
        // Unsupported or rejected hints must not prevent playback.
      }
    },
    context(current, create) {
      if (current && current.state !== 'closed' && contextGenerations.get(current) === generation) return current;
      if (current && current.state !== 'closed') void current.close().catch(() => {});
      const replacement = create();
      contextGenerations.set(replacement, generation);
      return replacement;
    }
  };
}

const recovery = createMediaPlaybackRecovery();

// On iPhone browsers, classify deliberate Web Audio as media playback so it
// can sound in Silent Mode. Call before creating/resuming the audio context.
export function requestMediaPlaybackSession(navigatorRef = globalThis.navigator) {
  recovery.request(navigatorRef);
}

export function recoverPlaybackContext(current, create) {
  return recovery.context(current, create);
}

// A substantial site-wide lift makes the browser instruments comfortable for
// practice beside ordinary media. The compressor catches overlapping drum and
// chord peaks so the extra gain does not become hard digital clipping.
export function boostedAudioOutput(context) {
  if (outputs.has(context)) return outputs.get(context);

  const input = context.createGain();
  const limiter = context.createDynamicsCompressor();
  input.gain.value = 3;
  limiter.threshold.value = -2.5;
  limiter.knee.value = 3;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.16;
  input.connect(limiter).connect(context.destination);
  outputs.set(context, input);
  return input;
}
