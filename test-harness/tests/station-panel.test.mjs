// Station panel layout. These assertions exist because the panel's geometry is
// what the controller HIT-TESTS against: if the field collapses or the strip
// escapes the body, taps land on nothing and the failure is silent on screen.
import { STATION_BAYS, layoutStationPanel, stationStripMetrics } from '../../src/ui/stationPanel.js';

let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch {
    r = false;
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
};

ok('a closed panel collapses onto the bar', () => {
  const L = layoutStationPanel(430, 600, 0);
  return L.bot === L.topY;
});
ok('an open panel reaches its full extent', () => {
  const L = layoutStationPanel(430, 600, 1);
  return L.bot === L.botFull && L.bot > L.topY;
});
ok('opening is monotonic — it never travels backwards', () => {
  let prev = -1;
  for (let p = 0; p <= 1.0001; p += 0.05) {
    const L = layoutStationPanel(430, 600, p);
    if (L.bot < prev) return false;
    prev = L.bot;
  }
  return true;
});

// the geometry the controller hit-tests
ok('the field keeps a positive height across plausible viewports', () => {
  for (const [w, h] of [
    [320, 480],
    [430, 600],
    [390, 844],
    [768, 1024],
  ]) {
    if (layoutStationPanel(w, h, 1).fieldH <= 0) return false;
  }
  return true;
});
ok('the strip never escapes the panel body', () => {
  for (const [w, h] of [
    [320, 480],
    [430, 600],
    [390, 844],
    [768, 1024],
  ]) {
    const L = layoutStationPanel(w, h, 1);
    if (L.stripY + L.stripH > L.bot) return false;
    if (L.stripY <= L.fieldY) return false;
  }
  return true;
});
ok('the panel stays inside the viewport with its padding', () => {
  const W = 430;
  const L = layoutStationPanel(W, 600, 1);
  return L.x0 > 0 && L.x0 + L.w < W && L.bot < 600;
});

// the strip's own metrics
ok('portrait slots are portrait-shaped, not square', () => {
  const m = stationStripMetrics(layoutStationPanel(430, 600, 1));
  return m.iconW > 0 && m.iconH > 0 && m.iconW < m.iconH;
});
ok('slot pitch leaves a real gap between slots', () => {
  const m = stationStripMetrics(layoutStationPanel(430, 600, 1));
  return m.pitch > m.iconW;
});
ok('the label band leaves room for a line of the bitmap font', () => {
  const m = stationStripMetrics(layoutStationPanel(430, 600, 1));
  return m.labelH >= 7 && m.padY * 2 + m.iconH + m.labelH <= layoutStationPanel(430, 600, 1).stripH;
});

// the bays
ok('MECHANIC is present — the one bay with defined behaviour', () =>
  STATION_BAYS.some((b) => b.id === 'mech'));
ok('bay ids are unique', () => new Set(STATION_BAYS.map((b) => b.id)).size === STATION_BAYS.length);

console.log(`station-panel: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
