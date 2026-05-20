#!/usr/bin/env python3
"""
Re-derive the 5 IDLE_PARTS (legs / torso / bArm / head / fArm) from the
reference idle frame, with each part's runs in correct joint-LOCAL
coordinates.

Why this exists
---------------
Hand-transcribing arm runs and eyeballing them against the reference
kept producing arms that didn't match. The robust fix is to take the
extracted reference frame (the source of truth, rendered pixel-perfect
by `flat` mode) and split it programmatically:

  reference pixel (rx, ry)  ->  world (rx - anchorX, ry)
  part-local run            =  world - jointWorldRest

At REST the rigged render then reproduces the flat reference exactly,
because each part is just translated back to its joint.

Region assignment (reference idle[0]: 9 wide x 22 tall, anchorX=3.5,
y=0 bottom). Material map verified from the extracted frame:

   y14-21  hair + face        -> head
   y10-13  navy torso          -> torso
   y6-9    arm band:
             x0,1,2  bright skin  -> bArm (rear arm)
             x3,4,5  navy         -> torso
             x6,7    darker skin  -> fArm (lead arm)
   y0-5    legs / boots        -> legs

Joint REST world positions (from the prototype REST block):
   hipMid       (0,    5)
   shoulderMid  (0,    13)
   bShoulder    (-1.5, 13)
   fShoulder    (1.5,  13)
   headPivot    (0,    14)

Input:  /tmp/idle0.json  (extracted reference frame; see extract step)
Output: IDLE_PARTS JS object printed to stdout, diagnostics to stderr.
"""
import json
import sys

FRAME = json.load(open('/tmp/idle0.json'))
ANCHOR_X = FRAME['anchorX']
GRID = {(r['x'], r['y']): r['c'] for r in FRAME['runs']}

JOINT = {
    'hipMid': (0.0, 5.0),
    'shoulderMid': (0.0, 13.0),
    'bShoulder': (-1.5, 13.0),
    'fShoulder': (1.5, 13.0),
    'headPivot': (0.0, 14.0),
}
ATTACH = {
    'legs': 'hipMid',
    'torso': 'shoulderMid',
    'bArm': 'bShoulder',
    'head': 'headPivot',
    'fArm': 'fShoulder',
}


def region_for(rx, ry):
    """Which part owns reference pixel (rx, ry).

    Verified against the old hand-authored split:
      legs  = y0..5
      head  = y14..21
      bArm  = ref columns x0,x1  over y6..13  (rear arm + its navy
              sleeve where the shirt covers the upper arm)
      fArm  = ref columns x6,x7  over y6..13  (lead arm + hand)
      torso = ref columns x2..x5 over y6..13  (navy shirt body)
    """
    if ry <= 5:
        return 'legs'
    if ry >= 14:
        return 'head'
    # torso band y6..13 — arms are the two outer column pairs
    if rx <= 1:
        return 'bArm'   # rear arm (ref x0, x1)
    if rx >= 6:
        return 'fArm'   # lead arm (ref x6, x7)
    return 'torso'      # navy center (ref x2..x5)


def main():
    parts = {name: [] for name in ATTACH}
    for (rx, ry), c in GRID.items():
        part = region_for(rx, ry)
        jx, jy = JOINT[ATTACH[part]]
        wx, wy = rx - ANCHOR_X, ry            # world position
        parts[part].append({'y': wy - jy, 'x': wx - jx, 'w': 1, 'c': c})

    for name in parts:
        parts[name].sort(key=lambda r: (-r['y'], r['x']))

    order = ['legs', 'torso', 'bArm', 'head', 'fArm']
    out = ['      const IDLE_PARTS = {']
    for name in order:
        joint = ATTACH[name]
        jx, jy = JOINT[joint]
        # pivotSprite = reference pixel coord sitting at the joint
        out.append(f'        {name}: {{')
        out.append(f'          attachJoint: "{joint}",')
        out.append(f'          pivotSprite: [{jx + ANCHOR_X:.1f}, {jy:.0f}],')
        out.append('          runs: [')
        for r in parts[name]:
            out.append(
                f'            {{ y: {r["y"]:5.1f}, x: {r["x"]:6.2f}, '
                f'w: {r["w"]}, c:"{r["c"]}" }},'
            )
        out.append('          ],')
        out.append('        },')
    out.append('      };')
    print('\n'.join(out))

    for name in order:
        ys = [r['y'] for r in parts[name]]
        xs = [r['x'] for r in parts[name]]
        print(f'{name:6s}: {len(parts[name]):3d} runs  '
              f'y[{min(ys):+.1f}..{max(ys):+.1f}]  '
              f'x[{min(xs):+.2f}..{max(xs):+.2f}]', file=sys.stderr)
    total = sum(len(parts[n]) for n in order)
    print(f'total: {total} runs (reference has {len(FRAME["runs"])})',
          file=sys.stderr)


if __name__ == '__main__':
    main()
