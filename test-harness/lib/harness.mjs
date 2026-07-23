// Shared gate scaffold.
//
// Thirty suites predate this file and each carries its own copy of the same counter,
// in two idioms: ok(name, fn) and assert(cond, msg). Both are supported here so a
// migration is a mechanical swap rather than a rewrite. Existing suites were left
// alone deliberately — they are green, and churning thirty working gates to remove
// boilerplate trades a real risk for a cosmetic gain. Use this in new suites.
//
//   import { harness } from '../lib/harness.mjs';
//   const t = harness('inventory-items');
//   t.ok('weapons carry damage/range', () => ...);
//   t.assert(cond, 'message');
//   t.done();                            // prints the tally, exits non-zero on any fail
//
// The exception wrapper is the important part. A gate that throws — because an API
// drifted out from under it — must not be indistinguishable from a gate whose logic
// failed. `name` is printed either way, but VERBOSE=1 gives the stack, which is the
// difference between "the terrain is broken" and "that accessor was removed in June".

export function harness(label) {
  let pass = 0;
  let fail = 0;

  const record = (name, okness, err) => {
    if (okness) {
      pass++;
      return;
    }
    fail++;
    console.log('FAIL:', name);
    if (err && process.env.VERBOSE) console.error(err);
  };

  return {
    /** Assert via a thunk. Throwing counts as failure, and VERBOSE=1 shows why. */
    ok(name, fn) {
      let r = false;
      let err = null;
      try {
        r = fn();
      } catch (e) {
        err = e;
      }
      record(name, r === true, err);
      return r === true;
    },

    /** Assert a value directly, for suites written in the assert(cond, msg) idiom. */
    assert(cond, msg) {
      record(msg, !!cond, null);
      return !!cond;
    },

    /** Current tally, for suites that print their own sub-section totals. */
    tally() {
      return { pass, fail };
    },

    /** Print the tally and exit. Non-zero if anything failed — run.mjs reads the code. */
    done() {
      console.log(`${label}: ${pass} passed, ${fail} failed`);
      process.exit(fail ? 1 : 0);
    },
  };
}

// ── allOf: .every() that cannot pass on nothing ─────────────────────────────
//
// `[].every(pred)` is true. That is correct JavaScript and a trap in a gate: an
// assertion of the form `itemsByKind('weapon').every(isWellFormed)` says nothing
// at all if the catalog returns no weapons, and it says it in green.
//
// Measured 2026-07-19: stubbing `itemsByKind` to return [] left inventory-items at
// 17 passed / 1 failed. Five separate assertions -- about weapons, consumables,
// materials, warp cores and glint -- all passed on empty sets. Only a dedicated
// partition check noticed anything was wrong.
//
// Use this wherever the collection is COMPUTED rather than a module-level literal.
// A fixed array like STAT_KEYS cannot be empty and does not need it.
export function allOf(list, pred) {
  return Array.isArray(list) && list.length > 0 && list.every(pred);
}

// ── stripCode / stripSh: THE canonical comment strips (Gate Housekeeping S2) ──
//
// A source-scanning gate that does not strip comments can be satisfied by its
// own prose -- it has happened twice on the record, both caught only by
// break-proofs. Every gate that reads source and pattern-matches it runs the
// text through one of these first; gate-hollowness.test.mjs enforces the law
// mechanically by looking for these calls.
export function stripCode(raw) {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, ' ') // block comments
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ') // line comments ("://"-safe)
    .replace(/<!--[\s\S]*?-->/g, ' '); // html comments (editor/prototype pages)
}
export function stripSh(raw) {
  return raw
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n');
}
