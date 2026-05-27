#!/usr/bin/env python3
"""Walk-cycle frame authoring — 8 hand-designed keyframes for the rigged crew sprite.

Coordinate system (matching crew-rig-prototype.html):
  - x = 0 is body center, +x is forward (character faces right)
  - y = 0 is ground, +y is up
  - Body span: x ∈ [-3, +3], y ∈ [0, 13]
  - Head drawn separately at joint position, not in these frames

Each pose is defined as a list of (y, x, color) tuples. The output is a
JS array of {y, x, w, c} runs, run-length merged where adjacent.

Walk cycle structure (8 frames @ 6fps = 1.33s cycle):
  F0: right foot strike (front foot planted on ground, arm back)
  F1: weight on right foot, left foot lifting back
  F2: passing pose — left foot swinging forward at hip height
  F3: left foot reaching forward (about to plant)
  F4: left foot strike (mirror of F0 with legs swapped)
  F5: weight on left, right foot lifting back
  F6: passing pose mirror
  F7: right foot reaching forward (about to plant — closing cycle)

The mirror pairs (0,4), (1,5), (2,6), (3,7) share structure but with
front/back legs and arms swapped. Each is hand-authored — not
mechanically mirrored — so subtle pixel-level differences read as
natural variation, not robotic symmetry.
"""

# Palette — picked to give the rigged sprite a unified material story.
# Each constant is (hex, kind) where kind matches the runtime category:
#   's' = skin, 't' = shirt, 'p' = pants/belt, 'b' = boots, 'e' = eye
SKIN_DEEP    = ('#9f7450', 's')
SKIN_SHADOW  = ('#b4845c', 's')
SKIN_MID     = ('#c7946a', 's')
SKIN_LIGHT   = ('#d9a579', 's')
SKIN_BRIGHT  = ('#e7b88e', 's')
SKIN_PEAK    = ('#f0c7a1', 's')

SHIRT_DARK   = ('#0f1828', 't')
SHIRT_BODY   = ('#1a2438', 't')
SHIRT_MID    = ('#243054', 't')
SHIRT_LIGHT  = ('#3a4878', 't')

PANT_DARK    = ('#0e0703', 'p')
PANT_BODY    = ('#1a0e05', 'p')
PANT_MID     = ('#2c1a0e', 'p')
PANT_LIGHT   = ('#48291a', 'p')
PANT_PEAK    = ('#5e3a23', 'p')

BOOT_DARK    = ('#080404', 'b')
BOOT_MID     = ('#16100c', 'b')
BOOT_EDGE    = ('#2c1a14', 'b')

# Belt classifies as pants — same warm-brown family, recolors together
BELT_DARK    = ('#33200e', 'p')
BELT_MID     = ('#5a3a1c', 'p')

# Helper: build a frame from a list of (y, x, (hex, kind)) cells.
def cells(*args):
    return [(y, x, c[0], c[1]) for (y, x, c) in args]


# ────────────────────────────────────────────────────────────────────
# FRAME 0 — Right foot strike (front foot just hit ground)
#   Front leg planted at +x (knee slightly bent, foot at y=0)
#   Back leg lifting at -x (foot at y=1, knee bent)
#   Body leaning slightly forward (upper torso shifted +0.5)
#   Front arm (visible side) swinging BACK (hand behind hip)
#   Back arm (far side, partial) swinging FORWARD
# ────────────────────────────────────────────────────────────────────
F0 = cells(
    # ── y=13: shoulder line (top of torso) ──
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    # ── y=12: upper torso + arm starts ──
    (12, -2, SKIN_SHADOW),                       # back arm (peeking behind torso)
    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY),  (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_BRIGHT),                        # front arm (swinging back)

    # ── y=11: mid torso, both arms visible ──
    (11, -2, SKIN_SHADOW),
    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY),  (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_LIGHT),                         # front arm continuing back

    # ── y=10: lower torso, arms hanging ──
    (10, -1, SHIRT_DARK),   (10, 0, SHIRT_BODY), (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),
    (10, 3, SKIN_MID),                           # front hand (back swing apex)

    # ── y=9: belt line ──
    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),

    # ── y=8: hip / waistband (pants top) ──
    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    # ── y=7: upper thigh — legs starting to separate ──
    (7, -2, PANT_DARK),                          # back leg shifted left
    (7, -1, PANT_BODY),
    (7,  1, PANT_MID),                           # front leg right side
    (7,  2, PANT_LIGHT),

    # ── y=6: thighs continuing ──
    (6, -2, PANT_DARK),
    (6,  1, PANT_BODY),
    (6,  2, PANT_LIGHT),

    # ── y=5: knees — back knee bending higher, front knee straight ──
    (5, -2, PANT_BODY),                          # back thigh (knee folded up)
    (5,  1, PANT_MID),                           # front thigh→shin
    (5,  2, PANT_LIGHT),

    # ── y=4: back shin diagonal up, front shin straight ──
    (4, -3, PANT_DARK),                          # back shin reaching back
    (4, -2, PANT_BODY),
    (4,  1, PANT_MID),
    (4,  2, PANT_LIGHT),

    # ── y=3: back shin lowering, front shin continuing ──
    (3, -3, PANT_BODY),
    (3,  1, PANT_DARK),
    (3,  2, PANT_MID),

    # ── y=2: back foot heel lifting, front shin/ankle ──
    (2, -3, PANT_DARK),
    (2,  1, PANT_DARK),
    (2,  2, PANT_BODY),

    # ── y=1: back boot raised off ground ──
    (1, -3, BOOT_MID),
    (1, -2, BOOT_DARK),
    (1,  1, BOOT_DARK),
    (1,  2, BOOT_MID),

    # ── y=0: front boot planted on ground ──
    (0,  1, BOOT_DARK),
    (0,  2, BOOT_MID),
)


# ────────────────────────────────────────────────────────────────────
# FRAME 1 — Weight shifting onto front foot, back foot lifting higher
#   Front foot still planted but back foot now clearly off ground
#   Body weight more centered over front foot
#   Arms continuing their swing
# ────────────────────────────────────────────────────────────────────
F1 = cells(
    # Shoulder + upper torso (slight forward shift +0.5 px conceptually)
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    (12, -2, SKIN_SHADOW),
    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY), (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_BRIGHT),  # front arm starting return swing

    (11, -2, SKIN_MID),    # back arm completing its forward swing
    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY), (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_LIGHT),

    (10, -2, SKIN_SHADOW), # back arm reaching down/forward
    (10, -1, SHIRT_DARK),  (10, 0, SHIRT_BODY), (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),

    # Belt
    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),

    # Waistband / hip
    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    # Thighs — back leg knee starting to lift higher
    (7, -2, PANT_DARK),
    (7, -1, PANT_BODY),
    (7,  0, PANT_BODY),    # back thigh continuing under hip as knee lifts
    (7,  1, PANT_MID),
    (7,  2, PANT_LIGHT),

    # y=6 — back knee lifting (now visible folded under hip)
    (6, -1, PANT_DARK),    # back thigh swinging up
    (6,  1, PANT_BODY),
    (6,  2, PANT_LIGHT),

    # y=5 — back shin folding up, front leg vertical
    (5, -1, PANT_BODY),
    (5,  1, PANT_MID),
    (5,  2, PANT_LIGHT),

    # y=4 — front shin
    (4,  1, PANT_MID),
    (4,  2, PANT_LIGHT),
    # back foot peeking out at y=3-4 (foot lifted high, behind body)
    (4, -2, PANT_DARK),

    # y=3 — front shin, back foot
    (3, -2, BOOT_MID),    # back boot lifted to ~waist level
    (3,  1, PANT_DARK),
    (3,  2, PANT_MID),

    # y=2
    (2, -2, BOOT_DARK),
    (2,  1, PANT_DARK),
    (2,  2, PANT_BODY),

    # y=1 — only front boot near ground level
    (1,  1, BOOT_DARK),
    (1,  2, BOOT_MID),

    # y=0 — front boot fully planted
    (0,  1, BOOT_DARK),
    (0,  2, BOOT_MID),
)


# ────────────────────────────────────────────────────────────────────
# FRAME 2 — Passing pose: back foot at peak swing (knee very bent, foot at hip height)
#   This is the visually "tallest" frame — bob peaks here
#   Front foot still planted but body weight perfectly above it
#   Back foot at knee/hip level, knee max bent
#   Arms crossing center (mid-swing)
# ────────────────────────────────────────────────────────────────────
F2 = cells(
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY), (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_MID),     # front arm at apex of return

    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY), (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_LIGHT),

    (10, -2, SKIN_LIGHT),  # back arm forward apex (visible past body)
    (10, -1, SHIRT_DARK),  (10, 0, SHIRT_BODY), (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),

    (9, -2, SKIN_MID),     # back hand reaching further forward
    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),

    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    # Both thighs now converging — back leg folded up to hip level
    (7, -1, PANT_BODY),   # back thigh tucked under
    (7,  0, PANT_DARK),
    (7,  1, PANT_MID),
    (7,  2, PANT_LIGHT),

    # y=6 — back foot at this height (max lift), front leg vertical
    (6,  0, PANT_BODY),   # back leg knee
    (6,  1, BOOT_DARK),   # back boot at hip height
    (6,  2, BOOT_MID),

    # y=5 — front thigh-to-shin
    (5,  1, PANT_MID),
    (5,  2, PANT_LIGHT),

    # y=4 — front shin
    (4,  1, PANT_MID),
    (4,  2, PANT_LIGHT),

    # y=3
    (3,  1, PANT_BODY),
    (3,  2, PANT_MID),

    # y=2 — front ankle
    (2,  1, PANT_DARK),
    (2,  2, PANT_BODY),

    # y=1
    (1,  1, BOOT_DARK),
    (1,  2, BOOT_MID),

    # y=0 — front foot planted
    (0,  1, BOOT_DARK),
    (0,  2, BOOT_MID),
)


# ────────────────────────────────────────────────────────────────────
# FRAME 3 — Reaching: back foot has now swung forward, extending out to become new front foot
#   The back foot is now AHEAD of the old front foot in screen-X
#   Old front foot is starting to lift (heel rising)
#   Body slightly leaned forward
#   Arms swapping their swing direction
# ────────────────────────────────────────────────────────────────────
F3 = cells(
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY), (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_LIGHT),   # front arm now swinging forward
    (12, -2, SKIN_BRIGHT), # back arm starting backward swing

    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY), (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_BRIGHT),
    (11, -2, SKIN_MID),

    (10, -1, SHIRT_DARK),  (10, 0, SHIRT_BODY), (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),
    (10, 3, SKIN_PEAK),    # front hand swinging forward, apex visible

    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),

    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    # Back leg reaching forward — its foot now extends AHEAD
    (7, -1, PANT_BODY),    # old back thigh moving forward
    (7,  1, PANT_MID),     # old front thigh (now becoming back)
    (7,  2, PANT_LIGHT),

    # y=6 — both legs visible side-by-side
    (6,  0, PANT_BODY),    # new front thigh
    (6,  1, PANT_BODY),    # old front thigh
    (6,  2, PANT_LIGHT),

    # y=5 — knees
    (5,  1, PANT_MID),     # old front thigh
    (5,  2, PANT_LIGHT),
    (5,  0, PANT_BODY),    # new front leg knee

    # y=4 — old front leg vertical-ish, new front extending forward
    (4,  1, PANT_DARK),
    (4,  2, PANT_BODY),
    (4,  3, PANT_MID),     # new front shin reaching forward
    (4,  4, PANT_LIGHT),

    # y=3 — old front shin, new front extending
    (3,  1, PANT_DARK),
    (3,  2, PANT_BODY),
    (3,  4, PANT_MID),

    # y=2 — old front foot heel-down, new front foot reaching out
    (2,  1, PANT_DARK),
    (2,  2, BOOT_EDGE),
    (2,  4, PANT_DARK),

    # y=1 — old front foot heel-rise, new front foot near ground
    (1,  2, BOOT_DARK),
    (1,  3, BOOT_DARK),
    (1,  4, BOOT_MID),

    # y=0 — both feet at ground level, transition
    (0,  2, BOOT_DARK),
    (0,  3, BOOT_DARK),
)


# ────────────────────────────────────────────────────────────────────
# FRAMES 4-7: Mirror of 0-3 but legs/arms swapped
# The "front foot" role flips: now the LEFT leg (which was back) is forward
# ────────────────────────────────────────────────────────────────────

# FRAME 4 — Left foot strike (mirror of F0)
#   Front foot was at +1.5, now the FORWARD leg is the OTHER leg
#   In screen terms: front foot still at +x (same position), but it's a different leg
#   The leg variation can show subtle differences (slightly different boot tone, slightly different lean)
F4 = cells(
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    (12, -2, SKIN_BRIGHT), # back arm SWINGING BACK now (was forward in F0)
    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY), (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_SHADOW),  # front arm SWINGING FORWARD now

    (11, -2, SKIN_LIGHT),
    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY), (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_SHADOW),

    (10, -2, SKIN_MID),    # back arm reaching down at apex back
    (10, -1, SHIRT_DARK),  (10, 0, SHIRT_BODY), (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),

    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),

    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    # Now LEFT leg (negative x) is FORWARD, RIGHT leg is BACK
    # Front leg (the "new" lead) — slightly different angle from F0 to vary
    (7, -2, PANT_DARK),                          # back leg (was right, was front)
    (7, -1, PANT_BODY),
    (7,  1, PANT_MID),
    (7,  2, PANT_LIGHT),

    (6, -2, PANT_DARK),
    (6,  1, PANT_BODY),
    (6,  2, PANT_LIGHT),

    (5, -2, PANT_BODY),
    (5,  1, PANT_MID),
    (5,  2, PANT_LIGHT),

    (4, -3, PANT_DARK),
    (4, -2, PANT_BODY),
    (4,  1, PANT_MID),
    (4,  2, PANT_LIGHT),

    (3, -3, PANT_BODY),
    (3,  1, PANT_DARK),
    (3,  2, PANT_MID),

    (2, -3, PANT_DARK),
    (2,  1, PANT_DARK),
    (2,  2, PANT_BODY),

    (1, -3, BOOT_MID),
    (1, -2, BOOT_DARK),
    (1,  1, BOOT_DARK),
    (1,  2, BOOT_MID),

    (0,  1, BOOT_DARK),
    (0,  2, BOOT_MID),
)


# FRAME 5 — Weight onto front (mirror of F1)
F5 = cells(
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    (12, -2, SKIN_BRIGHT),
    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY), (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_SHADOW),

    (11, -2, SKIN_LIGHT),
    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY), (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_MID),

    (10, -2, SKIN_BRIGHT), (10, -1, SHIRT_DARK),
    (10, 0, SHIRT_BODY),   (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),

    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),
    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    (7, -2, PANT_DARK),
    (7, -1, PANT_BODY),
    (7,  0, PANT_BODY),
    (7,  1, PANT_MID),
    (7,  2, PANT_LIGHT),

    (6, -1, PANT_DARK),
    (6,  1, PANT_BODY),
    (6,  2, PANT_LIGHT),

    (5, -1, PANT_BODY),
    (5,  1, PANT_MID),
    (5,  2, PANT_LIGHT),

    (4,  1, PANT_MID),
    (4,  2, PANT_LIGHT),
    (4, -2, PANT_DARK),

    (3, -2, BOOT_MID),
    (3,  1, PANT_DARK),
    (3,  2, PANT_MID),

    (2, -2, BOOT_DARK),
    (2,  1, PANT_DARK),
    (2,  2, PANT_BODY),

    (1,  1, BOOT_DARK),
    (1,  2, BOOT_MID),

    (0,  1, BOOT_DARK),
    (0,  2, BOOT_MID),
)


# FRAME 6 — Passing (mirror of F2)
F6 = cells(
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY), (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_MID),

    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY), (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_LIGHT),

    (10, -2, SKIN_LIGHT),
    (10, -1, SHIRT_DARK),  (10, 0, SHIRT_BODY), (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),

    (9, -2, SKIN_MID),
    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),

    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    (7, -1, PANT_BODY),
    (7,  0, PANT_DARK),
    (7,  1, PANT_MID),
    (7,  2, PANT_LIGHT),

    (6,  0, PANT_BODY),
    (6,  1, BOOT_DARK),
    (6,  2, BOOT_MID),

    (5,  1, PANT_MID),
    (5,  2, PANT_LIGHT),

    (4,  1, PANT_MID),
    (4,  2, PANT_LIGHT),

    (3,  1, PANT_BODY),
    (3,  2, PANT_MID),

    (2,  1, PANT_DARK),
    (2,  2, PANT_BODY),

    (1,  1, BOOT_DARK),
    (1,  2, BOOT_MID),

    (0,  1, BOOT_DARK),
    (0,  2, BOOT_MID),
)


# FRAME 7 — Reaching (mirror of F3, the other foot reaches forward to start cycle again)
F7 = cells(
    (13, -1, SHIRT_DARK),  (13, 0, SHIRT_BODY), (13, 1, SHIRT_MID),  (13, 2, SHIRT_LIGHT),

    (12, -1, SHIRT_DARK),  (12, 0, SHIRT_BODY), (12, 1, SHIRT_MID),  (12, 2, SHIRT_LIGHT),
    (12, 3, SKIN_SHADOW),  # front arm starts back swing
    (12, -2, SKIN_LIGHT),  # back arm peaking forward

    (11, -1, SHIRT_DARK),  (11, 0, SHIRT_BODY), (11, 1, SHIRT_MID),  (11, 2, SHIRT_LIGHT),
    (11, 3, SKIN_MID),
    (11, -2, SKIN_BRIGHT),

    (10, -1, SHIRT_DARK),  (10, 0, SHIRT_BODY), (10, 1, SHIRT_MID),  (10, 2, SHIRT_LIGHT),
    (10, -2, SKIN_PEAK),   # back hand peak forward

    (9, -1, BELT_DARK),    (9, 0, BELT_MID),    (9, 1, BELT_MID),    (9, 2, BELT_DARK),

    (8, -1, PANT_DARK),    (8, 0, PANT_BODY),   (8, 1, PANT_MID),    (8, 2, PANT_LIGHT),

    (7, -1, PANT_BODY),
    (7,  1, PANT_MID),
    (7,  2, PANT_LIGHT),

    (6, -1, PANT_BODY),
    (6,  0, PANT_BODY),
    (6,  2, PANT_LIGHT),

    (5, -2, PANT_BODY),
    (5, -1, PANT_MID),
    (5,  1, PANT_DARK),
    (5,  2, PANT_BODY),

    (4, -3, PANT_MID),
    (4, -2, PANT_LIGHT),
    (4,  1, PANT_DARK),
    (4,  2, PANT_BODY),

    (3, -3, PANT_MID),
    (3,  1, PANT_DARK),
    (3,  2, PANT_BODY),

    (2, -3, PANT_DARK),
    (2,  1, PANT_DARK),
    (2,  2, BOOT_EDGE),

    (1, -3, BOOT_DARK),
    (1, -2, BOOT_MID),
    (1,  2, BOOT_DARK),

    (0, -3, BOOT_DARK),
    (0,  2, BOOT_DARK),
)


FRAMES = [F0, F1, F2, F3, F4, F5, F6, F7]


# ────────────────────────────────────────────────────────────────────
# Run-length merge + emit JS
# ────────────────────────────────────────────────────────────────────
def to_runs(frame):
    """Run-length merge. Cells are (y, x, color, kind) tuples."""
    by_y = {}
    for y, x, c, k in frame:
        by_y.setdefault(y, []).append((x, c, k))
    runs = []
    for y in sorted(by_y.keys(), reverse=True):  # top-down (highest y first)
        cells_sorted = sorted(by_y[y])
        i = 0
        while i < len(cells_sorted):
            j = i
            while (j + 1 < len(cells_sorted)
                   and cells_sorted[j+1][0] == cells_sorted[j][0] + 1
                   and cells_sorted[j+1][1] == cells_sorted[i][1]
                   and cells_sorted[j+1][2] == cells_sorted[i][2]):
                j += 1
            x, c, k = cells_sorted[i]
            w = j - i + 1
            runs.append((y, x, w, c, k))
            i = j + 1
    return runs


def emit_js():
    lines = ['// Generated by author_walk.py — 8 hand-authored walking keyframes.']
    lines.append('// Body runs only (no head — head drawn separately at runtime via drawHeadAssembled).')
    lines.append('// Each run carries `k` (kind): s=skin, t=shirt, p=pants/belt, b=boots.')
    lines.append('const WALK_BODY_FRAMES = [')
    for i, f in enumerate(FRAMES):
        lines.append(f'  // ─── frame {i} ─────────────────────────────────────')
        lines.append('  [')
        for y, x, w, c, k in to_runs(f):
            lines.append(f'    {{ y:{y:2d}, x:{x:3d}, w:{w}, c:"{c}", k:"{k}" }},')
        lines.append('  ],')
    lines.append('];')
    return '\n'.join(lines)


if __name__ == '__main__':
    print(emit_js())
