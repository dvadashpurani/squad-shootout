// Rooms kept in memory: used by the local server and the tests. Same two calls as the Redis store in api/index.mjs.
export function memoryStore() {
  const mem = new Map();
  return {
    read: async k => mem.get(k) ?? null,
    swap: async (k, old, next) => { if ((mem.get(k) ?? null) !== old) return false; mem.set(k, next); return true; },
  };
}
