import assert from 'node:assert/strict';
import {
  groupBoxOf,
  grabGroup,
  layersInMarquee,
  dragMoveGroup,
  dragScaleGroup,
  alignGroup,
  scaleGroupStep,
} from '../layout.js';

const approx = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: expected ${b}, got ${a}`);
const area = { w: 1000, h: 1000, unit: 500, wrap: false, safeW: 800, safeH: 800, midX: 0.5, midY: 0.5 };

const L1 = { id: 'L1', type: 'image', x: 0.4, y: 0.6, size: 0.2, aspect: 1, rot: 0, visible: true, locked: false };
const L2 = { id: 'L2', type: 'shape', x: 0.6, y: 0.4, size: 0.2, aspect: 1, rot: 0, visible: true, locked: false };
const L3 = { id: 'L3', type: 'shape', x: 0.5, y: 0.1, size: 0.1, aspect: 4, rot: 0, visible: true, locked: true };

// 1. Group bounding box & corner/body hit-test
const gb = groupBoxOf([L1, L2], area);
approx(gb.cx, 500, 'group cx');
approx(gb.cy, 500, 'group cy');
approx(gb.w, 400, 'group w');
approx(gb.h, 400, 'group h');
assert.equal(grabGroup(gb, area, gb.minX, gb.minY), 'scale-group');
assert.equal(grabGroup(gb, area, 500, 500), 'move-group');
assert.equal(grabGroup(gb, area, 50, 50), null);

// 2. Marquee selection captures visible unlocked overlapping items only
const marq = layersInMarquee([L1, L2, L3], area, 280, 280, 720, 950);
assert.deepEqual(marq, ['L1', 'L2']); // L3 is locked so excluded

// 3. Moving group preserves exact relative offset between items
const moved = dragMoveGroup({ groupBox: gb, X: 500, Y: 500, items: [L1, L2] }, area, 600, 550, [L1, L2]);
approx(moved.positions[0].x - moved.positions[1].x, L1.x - L2.x, 'relative dx preserved');
approx(moved.positions[0].y - moved.positions[1].y, L1.y - L2.y, 'relative dy preserved');
assert.ok(moved.positions[0].x > L1.x && moved.positions[0].y < L1.y);

// 4. Scaling group scales sizes & radial distance from group center proportionally
const scaled = dragScaleGroup({ groupBox: gb, X: 700, Y: 700, items: [L1, L2] }, area, 800, 800);
approx(scaled[0].size, 0.3, 'L1 size x1.5');
approx(scaled[1].size, 0.3, 'L2 size x1.5');
approx(scaled[0].x, 0.35, 'L1 x pushed radially x1.5');
approx(scaled[1].x, 0.65, 'L2 x pushed radially x1.5');

// 5. Aligning group moves bounding box cleanly without stacking items on top of each other
const leftAligned = alignGroup([L1, L2], area, 'left');
approx(leftAligned[0].x, 0.1, 'group left edge aligned cleanly');
approx(leftAligned[1].x - leftAligned[0].x, L2.x - L1.x, 'relative X preserved on align');

// 6. Discrete step scaling
const shrunk = scaleGroupStep([L1, L2], area, 0.5);
approx(shrunk[0].size, 0.1, 'step scale 0.5');
approx(shrunk[0].x, 0.45, 'step scale pulls toward center');

console.log('multiSelect: OK');
