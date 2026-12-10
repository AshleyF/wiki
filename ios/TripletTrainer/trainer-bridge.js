(() => {
  // Tell WebKit to use media playback for Web Audio, as in Didahdit.
  // The wiki never loads this iOS-only script.
  if (navigator.audioSession) {
    try { navigator.audioSession.type = 'playback'; }
    catch (error) { console.warn('Could not configure the trainer audio session', error); }
  }

  const post = message => window.webkit.messageHandlers.trainer.postMessage(message);
  const access = { inputs: new Map(), outputs: new Map(), onstatechange: null };
  let pending;
  let resolvePorts;
  function updatePorts(ports, entries, output) {
    const previous = new Map(ports);
    ports.clear();
    for (const { id, name } of entries) {
      const port = previous.get(id) ?? (output ? {
        id,
        send(bytes, timestamp = performance.now()) {
          post({ action: 'send', id, bytes: Array.from(bytes), delay: Math.max(0, timestamp - performance.now()) });
        },
        clear() { post({ action: 'clear', id }); }
      } : { id, onmidimessage: null });
      port.name = name;
      ports.set(id, port);
    }
  }
  window.__nativeTrainer = {
    ports({ inputs, outputs }) {
      updatePorts(access.inputs, inputs, false);
      updatePorts(access.outputs, outputs, true);
      resolvePorts?.(access);
      resolvePorts = null;
      access.onstatechange?.();
    },
    input({ id, bytes }) { access.inputs.get(id)?.onmidimessage?.({ data: bytes }); }
  };
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    value() {
      if (!pending) {
        pending = new Promise(resolve => { resolvePorts = resolve; });
        post({ action: 'ports' });
      }
      return pending;
    }
  });
  Object.defineProperty(navigator, 'wakeLock', {
    value: {
      async request() {
        const sentinel = new EventTarget();
        sentinel.released = false;
        sentinel.release = async () => {
          if (sentinel.released) return;
          sentinel.released = true;
          post({ action: 'wake', active: false });
          sentinel.dispatchEvent(new Event('release'));
        };
        post({ action: 'wake', active: true });
        return sentinel;
      }
    }
  });
})();
