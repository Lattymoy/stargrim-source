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
import { renderRoverSprite } from '../morph/rover.js';
import { buildFigure, figurePalette } from '../ui/figure.js';
import { PIX } from './cavernTerrain.js';

// the surface's own numbers (surfaceWorld sizeMorphBuffers): a 96x84 sprite whose contact row
// sits at 27/42 of its height, and its slight zoom on the machine (ROVER_SCALE).
// the figure sprite's buffer + anchor. On foot the player is the FIGURE (buildFigure), the
// same character the surface draws when dismounted, blitted at PIX so it lands on the
// ground's pixel grid at the surface's size. FIG_SCALE mirrors the surface's FIG_PX/16.
export const PLAYER_HEIGHT_U = 33;

const BUF_W = 64,
  BUF_H = 64,
  FIG_SCALE = 20 / 16,
  FIG_ANCHOR_FRAC = 0.92;

export function createPlayerRender({ field, view, combo = null }) {
  let figBuf = null,
    FC = null,
    FIG_ANCHOR = 0;
  const P = {
    // the figure's own buffer, for a probe that wants to see the character alone rather
    // than through a frame full of terrain
    get sprite() {
      return figBuf ? figBuf.toDataURL() : null;
    },
    player: { x: 0, y: 0 },
    figPhase: 0,
    figMov: 0,
    figRun: 0,
    figHeading: 0,
    comboActive: false,
    comboT: 0,
    weapon: 'rifle', // the crew's rolled class: 'melee' | 'pistol' | 'rifle' (S4)
    rifleCarry: 1, // two-handed low-ready hold, including while sprinting
    pistolCarry: 0, // handgun carry (the pistol class)
    bladeCarry: 0, // the two-handed melee blade, drawn and held
    slash: 0, // the authored swing (figureSlashPhase), phase-locked to the combo clock
    shoot: 0, // combat aim, 0..1: low-ready out of a fight, raised and firing in one
    t: 0,
    draw(vctx) {
      if (!figBuf) {
        figBuf = document.createElement('canvas');
        figBuf.width = BUF_W;
        figBuf.height = BUF_H;
        FIG_ANCHOR = Math.round(figBuf.height * FIG_ANCHOR_FRAC);
        FC = figurePalette();
      }
      const z = field.hfAt(P.player.x, P.player.y);
      const fx = view.projX(P.player.x) | 0,
        fy = view.projY(P.player.y, z) | 0;
      // THE FIGURE ON FOOT, carrying the rifle. `shoot` raises the weapon and drives the
      // firing pose (aim, recoil kick, muzzle climb) -- eased toward 1 by the sim while a
      // fight is on, back to 0 out of it, so the character shoulders the rifle levelling
      // into combat and lowers it after, the way the surface machine raises its cannon.
      // The rifle's own fire cadence lives inside the figure (firePh); the SIM fires the
      // rounds on the combo's strike steps, so pose and projectile stay in step.
      void combo; // the string lives in the SIM; the figure poses from carry + `shoot`
      const faces = buildFigure(FC, {
        phase: P.figPhase,
        mov: P.figMov,
        t: P.t,
        run: P.figRun,
        rifle: P.rifleCarry,
        pistol: P.pistolCarry,
        blade: P.bladeCarry,
        slash: P.slash,
        shoot: P.shoot,
      });
      const bc = figBuf.getContext('2d');
      bc.clearRect(0, 0, figBuf.width, figBuf.height);
      renderRoverSprite(figBuf, faces, FC, {
        // buildFigure's authored forward is a quarter-turn off world travel, exactly as
        // the surface's renderFigure accounts for. Without this the body walked sideways.
        heading: P.figHeading - Math.PI / 2,
        scale: FIG_SCALE,
        sun: 55,
        bands: 4,
        anchorY: FIG_ANCHOR,
      });
      // the contact shadow the machine stands on, grid-floored like every other sprite
      vctx.fillStyle = 'rgba(0,0,0,0.4)';
      vctx.beginPath();
      vctx.ellipse(
        Math.floor(fx / PIX) * PIX,
        Math.floor(fy / PIX) * PIX,
        // a figure's footprint, not the machine's: the surface uses FIG_PX*0.42 for the
        // on-foot shadow; scaled here to the blit, that is a small oval under two feet
        4.6 * PIX * 0.5,
        2.0 * PIX * 0.5,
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
      // the magnification. Blitting the figure at PIX makes it the surface's size AND puts its pixels
      // on the same grid as the ground it stands on, which is what the surface gets for free
      // by rendering everything through one buffer.
      vctx.imageSmoothingEnabled = false;
      vctx.drawImage(
        figBuf,
        Math.floor((fx - (figBuf.width * PIX) / 2) / PIX) * PIX,
        Math.floor((fy - FIG_ANCHOR * PIX) / PIX) * PIX,
        figBuf.width * PIX,
        figBuf.height * PIX,
      );
    },
  };
  return P;
}
