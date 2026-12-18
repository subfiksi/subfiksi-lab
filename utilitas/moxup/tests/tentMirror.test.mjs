import assert from 'node:assert/strict';
import { tentMirrorCopies } from '../layout.js';

const approx = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: expected ${b}, got ${a}`);

// 1. Mode 'none' returns only primary layer
const frontRoof = { id: 'L1', type: 'image', x: 0.5, y: 0.26, rot: 0, mirror: 'none' };
assert.equal(tentMirrorCopies(frontRoof).length, 1);

// 2. Mode '2way' mirrors opposite faces (0° and 180°)
const two = tentMirrorCopies(frontRoof, '2way');
assert.equal(two.length, 2);
approx(two[0].x, 0.5, '2way front x');
approx(two[0].y, 0.26, '2way front y');
approx(two[0].rot, 0, '2way front rot');
approx(two[1].x, 0.5, '2way back x');
approx(two[1].y, 0.74, '2way back y');
approx(two[1].rot, 180, '2way back rot');

// 3. Mode '4way' on Front Roof matches Depan / Kanan / Belakang / Kiri places & rotations
const fourRoof = tentMirrorCopies(frontRoof, '4way');
assert.equal(fourRoof.length, 4);
// Depan (0°)
approx(fourRoof[0].x, 0.5, 'front x');
approx(fourRoof[0].y, 0.26, 'front y');
approx(fourRoof[0].rot, 0, 'front rot');
// Kanan (-90°)
approx(fourRoof[1].x, 0.74, 'right x');
approx(fourRoof[1].y, 0.5, 'right y');
approx(fourRoof[1].rot, -90, 'right rot');
// Belakang (180°)
approx(fourRoof[2].x, 0.5, 'back x');
approx(fourRoof[2].y, 0.74, 'back y');
approx(fourRoof[2].rot, 180, 'back rot');
// Kiri (+90°)
approx(fourRoof[3].x, 0.26, 'left x');
approx(fourRoof[3].y, 0.5, 'left y');
approx(fourRoof[3].rot, 90, 'left rot');

// 4. Mode '4way' on Poni Depan matches all 4 valance strips cleanly
const frontValance = { id: 'L2', type: 'text', x: 0.5, y: 0.042, rot: 0, mirror: '4way' };
const fourVal = tentMirrorCopies(frontValance);
approx(fourVal[1].x, 0.958, 'valance right x');
approx(fourVal[1].y, 0.5, 'valance right y');
approx(fourVal[1].rot, -90, 'valance right rot');
approx(fourVal[2].x, 0.5, 'valance back x');
approx(fourVal[2].y, 0.958, 'valance back y');
approx(fourVal[2].rot, 180, 'valance back rot');
approx(fourVal[3].x, 0.042, 'valance left x');
approx(fourVal[3].y, 0.5, 'valance left y');
approx(fourVal[3].rot, 90, 'valance left rot');

// 5. Off-center point invariance (starting on Left face rotates cleanly to Front/Right/Back)
const leftOff = { id: 'L3', x: 0.26, y: 0.6, rot: 90, mirror: '4way' };
const fromLeft = tentMirrorCopies(leftOff);
approx(fromLeft[1].x, 0.4, 'left->front x');
approx(fromLeft[1].y, 0.26, 'left->front y');
approx(fromLeft[1].rot, 0, 'left->front rot');
approx(fromLeft[2].x, 0.74, 'left->right x');
approx(fromLeft[2].y, 0.4, 'left->right y');
approx(fromLeft[2].rot, -90, 'left->right rot');

console.log('tentMirror: OK');
