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
  let removals = 0;
  const entries = new Map();

  function touchEntry(entry) {
    entry.lastUsed = ++clock;
  }

  function protectedBytes() {
    let total = 0;
    for (const entry of entries.values()) {
      if (entry.refs > 0 || entry.pinned) total += entry.bytes;
    }
    return total;
  }

  function disposeEntry(entry, reason) {
    entries.delete(entry.key);
    bytes -= entry.bytes;
    if (reason === 'budget') evictions++;
    else removals++;
    if (typeof entry.dispose === 'function') entry.dispose(entry.resource, entry.key, reason);
  }

  function evictToBudget() {
    while (bytes > budget) {
      let victim = null;
      for (const entry of entries.values()) {
        if (entry.refs > 0 || entry.pinned) continue;
        if (!victim || entry.lastUsed < victim.lastUsed) victim = entry;
      }
      if (!victim) return false;
      disposeEntry(victim, 'budget');
    }
    return true;
  }

  function register(key, resource, pageBytes, { pinned = false, dispose = null } = {}) {
    if (!validKey(key)) throw new Error('page key must be a string or number');
    positiveBytes(pageBytes, 'page bytes');
    if (pageBytes > budget) {
      throw new Error(`page ${String(key)} exceeds residency budget`);
    }
    if (entries.has(key)) throw new Error(`page already registered: ${String(key)}`);
    if (protectedBytes() + pageBytes > budget) {
      throw new Error(`protected pages leave no residency budget for ${String(key)}`);
    }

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
    if (!evictToBudget()) throw new Error('residency budget invariant failed');
    return true;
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
    if (!evictToBudget()) throw new Error('residency budget invariant failed');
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
    const next = !!pinned;
    if (next && !entry.pinned && protectedBytes() + entry.bytes > budget) {
      throw new Error(`pinning page ${String(key)} exceeds residency budget`);
    }
    entry.pinned = next;
    touchEntry(entry);
    if (!entry.pinned && !evictToBudget()) throw new Error('residency budget invariant failed');
    return true;
  }

  function remove(key, { force = false } = {}) {
    const entry = entries.get(key);
    if (!entry) return false;
    if (!force && (entry.refs > 0 || entry.pinned)) return false;
    disposeEntry(entry, 'remove');
    return true;
  }

  function setBudget(nextBytes) {
    const next = positiveBytes(nextBytes, 'maxBytes');
    for (const entry of entries.values()) {
      if (entry.bytes > next) {
        throw new Error(`resident page ${String(entry.key)} exceeds new budget`);
      }
    }
    if (protectedBytes() > next) throw new Error('protected pages exceed new residency budget');
    budget = next;
    if (!evictToBudget()) throw new Error('residency budget invariant failed');
    return true;
  }

  function clear({ force = false } = {}) {
    for (const entry of [...entries.values()]) {
      if (!force && (entry.refs > 0 || entry.pinned)) continue;
      disposeEntry(entry, 'clear');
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
      removals,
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
