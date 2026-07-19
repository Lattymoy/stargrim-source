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
