import assert from 'node:assert/strict';
import { crc32, buildZip } from '../zipBuilder.js';

// Standard IEEE 802.3 CRC-32 test vector: "123456789" -> 0xCBF43926
assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);

const zip = buildZip([
  { name: 'INFO-CETAK.txt', data: 'Halo MOXUP' },
  { name: 'assets/logo-subfiksi.png', data: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]) },
]);

const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
assert.equal(dv.getUint32(0, true), 0x04034b50, 'Starts with Local File Header PK\\x03\\x04');

// Verify End of Central Directory at tail
const eocdOff = zip.length - 22;
assert.equal(dv.getUint32(eocdOff, true), 0x06054b50, 'Ends with EOCD PK\\x05\\x06');
assert.equal(dv.getUint16(eocdOff + 8, true), 2, 'Total entries = 2');
assert.equal(dv.getUint16(eocdOff + 10, true), 2, 'CD entries = 2');

const cdOff = dv.getUint32(eocdOff + 16, true);
assert.equal(dv.getUint32(cdOff, true), 0x02014b50, 'Central Directory starts with PK\\x01\\x02');

const asText = Buffer.from(zip).toString('utf8');
assert.ok(asText.includes('INFO-CETAK.txt') && asText.includes('assets/logo-subfiksi.png'));

console.log('zipBuilder: OK');
