// ── THE CAVERN'S PLAYER ──────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 8. The morph's rendering, moved verbatim from the
// walk view.
//
// The player IS the surface's machine, drawn through the surface's own three calls --
// buildWalker for the body, renderRoverSprite for the sprite, makePalette for the coat -- so
// the dungeon's player is not a lookalike that drifts. Only the BOT: buildRover and buildShip
// are not imported, because the other two forms are not in this scene.
//
// It is drawn on the PIXEL GRID, blitted at PIX, which is what makes it the surface's size:
// the surface renders its whole scene into a 1/PS buffer and upscales the lot, and the
// dungeon renders terrain at 1/PIX and sprites at view resolution, so the machine was the one
// thing in the frame that never got the magnification.
import { buildWalker, renderRoverSprite, makePalette } from '../morph/rover.js';
import { comboAnim } from '../space/combatCore.js';
import { PIX } from './cavernTerrain.js';

// the surface's own numbers (surfaceWorld sizeMorphBuffers): a 96x84 sprite whose contact row
// sits at 27/42 of its height, and its slight zoom on the machine (ROVER_SCALE).
const BUF_W = 96,
  BUF_H = 84,
  BOT_SCALE = 1.15;

export function createPlayerRender({ field, view, combo }) {
  let botBuf = null,
    BC = null,
    BOT_ANCHOR = 0;
  const P = {
    // the morph's own buffer, for a probe that wants to see the machine alone rather than
    // through a frame full of terrain (it is how the walker's facing was checked)
    get sprite() {
      return botBuf ? botBuf.toDataURL() : null;
    },
    player: { x: 0, y: 0 },
    figPhase: 0,
    figMov: 0,
    figHeading: 0,
    comboActive: false,
    comboT: 0,
    weapon: 'greatsword', // what the machine is holding
    gunAim: 0, // the cannon's raise, 0..1: low ready out of combat, levelled in a fight
    t: 0,
    draw(vctx) {
      if (!botBuf) {
        botBuf = document.createElement('canvas');
        botBuf.width = BUF_W;
        botBuf.height = BUF_H;
        BOT_ANCHOR = Math.round(botBuf.height * (27 / 42));
        BC = makePalette('ALLIANCE');
      }
      const z = field.hfAt(P.player.x, P.player.y);
      const fx = view.projX(P.player.x) | 0,
        fy = view.projY(P.player.y, z) | 0;
      // THE BOT, and only the bot. `m: 1` pins the walker fully deployed -- on the surface
      // that dial rides the rover-to-walker morph, and here there is nothing to morph FROM,
      // so it is held at the top of its range rather than animated. No susp (that is the
      // rover's suspension), no pitch or roll (that is flight), no ship faces at all.
      // the machine carries its weapon whenever it is up -- the surface's carry stance --
      // and the live combo step layers the swing on top of it
      const animNow = P.comboActive ? comboAnim(combo, P.comboT) : null;
      const faces = buildWalker(BC, {
        phase: P.figPhase,
        mov: P.figMov,
        m: 1,
        t: P.t,
        run: Math.max(0, Math.min(1, (P.figMov - 0.55) / 0.45)),
        // THE MACHINE CARRIES WHAT IT IS ARMED WITH. This was hardcoded to the greatsword,
        // so equipping the heavybolt underground left the bot swinging an invisible sword.
        weapon: P.weapon,
        // and it POSES with it, as the surface does: the sword's swing sequence, or the
        // cannon's aim raise -- low ready out of a fight, levelled in one -- with a fire beat
        // on the step that shoots. The rest beat reports idle, so it settles back to carry.
        ...(P.weapon === 'heavybolt'
          ? {
              gun:
                animNow && !animNow.idle
                  ? { aim: P.gunAim, [animNow.step.lob ? 'lob' : 'fire']: { t: animNow.at } }
                  : { aim: P.gunAim },
            }
          : animNow && !animNow.idle
            ? { atk: animNow }
            : {}),
      });
      const bc = botBuf.getContext('2d');
      bc.clearRect(0, 0, botBuf.width, botBuf.height);
      renderRoverSprite(botBuf, faces, BC, {
        heading: P.figHeading,
        scale: BOT_SCALE,
        sun: 55,
        bands: 4,
        anchorY: BOT_ANCHOR,
      });
      // the contact shadow the machine stands on, grid-floored like every other sprite
      vctx.fillStyle = 'rgba(0,0,0,0.4)';
      vctx.beginPath();
      vctx.ellipse(
        Math.floor(fx / PIX) * PIX,
        Math.floor(fy / PIX) * PIX,
        11 * PIX * 0.5,
        4.1 * PIX * 0.5,
        0,
        0,
        Math.PI * 2,
      );
      vctx.fill();
      // ── THE MORPH IS DRAWN ON THE PIXEL GRID (Mac 2026-07-19: "should be 1 to 1 as it is
      // on the surface") ──────────────────────────────────────────────────────────────
      // Same scale number, a third of the size, and the reason was never the number. The
      // SURFACE renders its whole scene -- terrain, morph, everything -- into a 1/PS buffer
      // and upscales it; the dungeon renders TERRAIN at 1/PIX and then draws sprites at full
      // view resolution on top, so the machine was the one thing in the frame that never got
      // the magnification. Blitting it at PIX makes it the surface's size AND puts its pixels
      // on the same grid as the ground it stands on, which is what the surface gets for free
      // by rendering everything through one buffer.
      vctx.imageSmoothingEnabled = false;
      vctx.drawImage(
        botBuf,
        Math.floor((fx - (botBuf.width * PIX) / 2) / PIX) * PIX,
        Math.floor((fy - BOT_ANCHOR * PIX) / PIX) * PIX,
        botBuf.width * PIX,
        botBuf.height * PIX,
      );
    },
  };
  return P;
}
