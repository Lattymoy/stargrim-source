import { createOmniPageResidency } from '../../src/render/omniPageResidency.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let result = false;
  try {
    result = fn();
  } catch {
    result = false;
  }
  if (result) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}`);
  }
}

ok('unheld pages evict in strict least-recently-used order', () => {
  const cache = createOmniPageResidency({ maxBytes: 100 });
  cache.register('a', { id: 'a' }, 50);
  cache.register('b', { id: 'b' }, 50);
  cache.touch('a');
  cache.register('c', { id: 'c' }, 50);
  const stats = cache.getStats();
  return cache.has('a') && !cache.has('b') && cache.has('c') && stats.evictions === 1;
});

ok('acquired pages are protected while an older unheld page is evicted', () => {
  const cache = createOmniPageResidency({ maxBytes: 100 });
  cache.register('held', { id: 'held' }, 60);
  cache.register('old', { id: 'old' }, 40);
  const held = cache.acquire('held');
  cache.register('new', { id: 'new' }, 40);
  const stats = cache.getStats();
  return (
    held.id === 'held' &&
    cache.has('held') &&
    !cache.has('old') &&
    cache.has('new') &&
    stats.heldPages === 1 &&
    stats.residentBytes === 100
  );
});

ok('registration fails before mutation when protected pages leave no room', () => {
  const cache = createOmniPageResidency({ maxBytes: 100 });
  cache.register('held', {}, 80);
  cache.acquire('held');
  try {
    cache.register('blocked', {}, 30);
    return false;
  } catch (error) {
    const stats = cache.getStats();
    return (
      error.message.includes('protected pages leave no residency budget') &&
      cache.has('held') &&
      !cache.has('blocked') &&
      stats.residentBytes === 80 &&
      stats.overBudgetBytes === 0
    );
  }
});

ok('pinning an already acquired page does not double-count protected bytes', () => {
  const cache = createOmniPageResidency({ maxBytes: 100 });
  cache.register('page', {}, 60);
  cache.acquire('page');
  cache.setPinned('page', true);
  const stats = cache.getStats();
  return stats.heldPages === 1 && stats.pinnedPages === 1 && stats.residentBytes === 60;
});

ok('pinning a new protected page cannot exceed the budget', () => {
  const cache = createOmniPageResidency({ maxBytes: 100 });
  cache.register('held', {}, 70);
  cache.acquire('held');
  cache.register('other', {}, 30);
  try {
    cache.setPinned('other', true);
    return false;
  } catch (error) {
    return error.message.includes('pinning page other exceeds residency budget');
  }
});

ok('shrinking the budget evicts unprotected pages', () => {
  const cache = createOmniPageResidency({ maxBytes: 120 });
  cache.register('a', {}, 60);
  cache.register('b', {}, 60);
  cache.touch('b');
  cache.setBudget(60);
  const stats = cache.getStats();
  return !cache.has('a') && cache.has('b') && stats.maxBytes === 60 && stats.residentBytes === 60;
});

ok('shrinking below protected bytes is rejected transactionally', () => {
  const cache = createOmniPageResidency({ maxBytes: 120 });
  cache.register('held', {}, 70);
  cache.acquire('held');
  try {
    cache.setBudget(60);
    return false;
  } catch (error) {
    const stats = cache.getStats();
    return (
      error.message.includes('protected pages exceed new residency budget') &&
      stats.maxBytes === 120 &&
      stats.residentBytes === 70
    );
  }
});

ok('release underflow is rejected', () => {
  const cache = createOmniPageResidency({ maxBytes: 100 });
  cache.register('page', {}, 50);
  try {
    cache.release('page');
    return false;
  } catch (error) {
    return error.message.includes('page is not acquired');
  }
});

ok('disposal callbacks distinguish budget eviction from explicit removal', () => {
  const disposed = [];
  const cache = createOmniPageResidency({ maxBytes: 50 });
  const dispose = (_resource, key, reason) => disposed.push(`${key}:${reason}`);
  cache.register('a', {}, 50, { dispose });
  cache.register('b', {}, 50, { dispose });
  cache.remove('b', { force: true });
  const stats = cache.getStats();
  return (
    disposed.join(',') === 'a:budget,b:remove' && stats.evictions === 1 && stats.removals === 1
  );
});

ok('oversized pages are rejected before ownership transfers', () => {
  const cache = createOmniPageResidency({ maxBytes: 100 });
  try {
    cache.register('huge', {}, 101);
    return false;
  } catch (error) {
    return error.message.includes('exceeds residency budget') && cache.getStats().residentPages === 0;
  }
});

ok('non-forced clear preserves held and pinned pages', () => {
  const cache = createOmniPageResidency({ maxBytes: 150 });
  cache.register('held', {}, 50);
  cache.register('pinned', {}, 50, { pinned: true });
  cache.register('free', {}, 50);
  cache.acquire('held');
  const complete = cache.clear();
  const stats = cache.getStats();
  return (
    !complete &&
    cache.has('held') &&
    cache.has('pinned') &&
    !cache.has('free') &&
    stats.residentPages === 2
  );
});

console.log(`omni-page-residency: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
