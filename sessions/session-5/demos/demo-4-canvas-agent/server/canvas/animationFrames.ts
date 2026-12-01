// tldraw's store and sync client batch their work per animation frame, which Node does not have, so the agent's peer
// gets one frame every 16 ms
globalThis.requestAnimationFrame ??= (callback) => setTimeout(() => callback(performance.now()), 16) as unknown as number;
globalThis.cancelAnimationFrame ??= (handle) => clearTimeout(handle);
