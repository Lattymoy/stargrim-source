// Runtime residency for paged omnidirectional atlases.
//
// Planning decides which page owns a frame. This module decides which decoded
// page resources remain resident under a byte budget. Acquired or pinned pages
// cannot be evicted; every other page follows strict least-recently-used order.

function positiveBytes(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive safe integer`);
  }
  return value;
}

function validKey(key) {
  return typeof key === 'string' || typeof key === 'number';
}

export function createOmniPageResidency({ maxBytes } = {}) {
  let budget = positiveBytes(maxBytes, 'maxBytes');
  let clock = 0;
  let bytes = 0;
  let evictions = 0;
  const entries = new Map();

  function touchEntry(entry) {
    entry.lastUsed = ++clock;
  }

  function disposeEntry(entry) {
    entries.delete(entry.key);
    bytes -= entry.bytes;
    evictions++;
    if (typeof entry.dispose === 'function') entry.dispose(entry.resource, entry.key);
  }

  function evictToBudget() {
    while (bytes > budget) {
      let victim = null;
      for (const entry of entries.values()) {
        if (entry.refs > 0 || entry.pinned) continue;
        if (!victim || entry.lastUsed < victim.lastUsed) victim = entry;
      }
      if (!victim) break;
      disposeEntry(victim);
    }
    return bytes <= budget;
  }

  function register(key, resource, pageBytes, { pinned = false, dispose = null } = {}) {
    if (!validKey(key)) throw new Error('page key must be a string or number');
    positiveBytes(pageBytes, 'page bytes');
    if (pageBytes > budget) {
      throw new Error(`page ${String(key)} exceeds residency budget`);
    }
    if (entries.has(key)) throw new Error(`page already registered: ${String(key)}`);

    const entry = {
      key,
      resource,
      bytes: pageBytes,
      refs: 0,
      pinned: !!pinned,
      dispose,
      lastUsed: 0,
    };
    touchEntry(entry);
    entries.set(key, entry);
    bytes += pageBytes;
    evictToBudget();
    return entries.has(key);
  }

  function acquire(key) {
    const entry = entries.get(key);
    if (!entry) return null;
    entry.refs++;
    touchEntry(entry);
    return entry.resource;
  }

  function release(key) {
    const entry = entries.get(key);
    if (!entry) return false;
    if (entry.refs <= 0) throw new Error(`page is not acquired: ${String(key)}`);
    entry.refs--;
    touchEntry(entry);
    evictToBudget();
    return true;
  }

  function touch(key) {
    const entry = entries.get(key);
    if (!entry) return false;
    touchEntry(entry);
    return true;
  }

  function setPinned(key, pinned) {
    const entry = entries.get(key);
    if (!entry) return false;
    entry.pinned = !!pinned;
    touchEntry(entry);
    if (!entry.pinned) evictToBudget();
    return true;
  }

  function remove(key, { force = false } = {}) {
    const entry = entries.get(key);
    if (!entry) return false;
    if (!force && (entry.refs > 0 || entry.pinned)) return false;
    disposeEntry(entry);
    return true;
  }

  function setBudget(nextBytes) {
    const next = positiveBytes(nextBytes, 'maxBytes');
    for (const entry of entries.values()) {
      if (entry.bytes > next) {
        throw new Error(`resident page ${String(entry.key)} exceeds new budget`);
      }
    }
    budget = next;
    return evictToBudget();
  }

  function clear({ force = false } = {}) {
    for (const entry of [...entries.values()]) {
      if (!force && (entry.refs > 0 || entry.pinned)) continue;
      disposeEntry(entry);
    }
    return entries.size === 0;
  }

  function has(key) {
    return entries.has(key);
  }

  function getStats() {
    let heldPages = 0;
    let pinnedPages = 0;
    for (const entry of entries.values()) {
      if (entry.refs > 0) heldPages++;
      if (entry.pinned) pinnedPages++;
    }
    return {
      maxBytes: budget,
      residentBytes: bytes,
      overBudgetBytes: Math.max(0, bytes - budget),
      residentPages: entries.size,
      heldPages,
      pinnedPages,
      evictions,
    };
  }

  return {
    register,
    acquire,
    release,
    touch,
    setPinned,
    remove,
    setBudget,
    clear,
    has,
    getStats,
  };
}
