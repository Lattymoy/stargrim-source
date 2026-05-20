#!/usr/bin/env python3
"""
Re-derive the 5 IDLE_PARTS (legs / torso / bArm / head / fArm) from the
reference idle frame, in correct joint-LOCAL coordinates.

NATIVE: 11 wide x 26 tall (anchorX = 5.5). The earlier 9x22 native was
too coarse — it merged the rear arm into the body and dropped the rear
hand. 11x26 is the modest bump that holds that detail.

  reference pixel (rx, ry)  ->  world (rx - anchorX, ry)
  part-local run            =  world - jointWorldRest

At REST the rigged render reproduces the flat reference exactly.

Region assignment (11x26 reference idle frame, y=0 bottom). Verified
from the material map:

   y15-25  hair + face        -> head
   y8-14   navy torso center  -> torso
   y7-14   arm columns:
             x1,x2   skin   -> bArm (rear arm)
             x8,x9   skin   -> fArm (lead arm)
   y0-7    legs / boots       -> legs

Joint REST world positions (must match the prototype REST block):
   hipMid       (0,  7)
   shoulderMid  (0,  15)
   bShoulder    (-2, 15)
   fShoulder    (2,  15)
   headPivot    (0,  16)

Input:  /tmp/idle0_11x26.json   (11x26 extracted reference frame)
Output: IDLE_PARTS JS to stdout, diagnostics to stderr.
"""
import json
import sys

FRAME = json.load(open('/tmp/idle0_11x26.json'))
ANCHOR_X = FRAME['anchorX']        # 5.5
GRID = {(r['x'], r['y']): r['c'] for r in FRAME['runs']}

JOINT = {
    'hipMid': (0.0, 7.0),
    'shoulderMid': (0.0, 15.0),
    'bShoulder': (-2.0, 15.0),
    'fShoulder': (2.0, 15.0),
    'headPivot': (0.0, 16.0),
}
ATTACH = {
    'legs': 'hipMid',
    'torso': 'shoulderMid',
    'bArm': 'bShoulder',
    'head': 'headPivot',
    'fArm': 'fShoulder',
}


def region_for(rx, ry):
    """Which part owns reference pixel (rx, ry)."""
    if ry <= 7:
        return 'legs'
    if ry >= 15:
        return 'head'
    # torso/arm band y8..14
    if rx <= 2:
        return 'bArm'   # rear arm columns x1,x2
    if rx >= 8:
        return 'fArm'   # lead arm columns x8,x9
    return 'torso'      # navy center x3..x7


def main():
    parts = {name: [] for name in ATTACH}
    for (rx, ry), c in GRID.items():
        part = region_for(rx, ry)
        jx, jy = JOINT[ATTACH[part]]
        wx, wy = rx - ANCHOR_X, ry
        parts[part].append({'y': wy - jy, 'x': wx - jx, 'w': 1, 'c': c})

    for name in parts:
        parts[name].sort(key=lambda r: (-r['y'], r['x']))

    order = ['legs', 'torso', 'bArm', 'head', 'fArm']
    out = ['      const IDLE_PARTS = {']
    for name in order:
        joint = ATTACH[name]
        jx, jy = JOINT[joint]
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
