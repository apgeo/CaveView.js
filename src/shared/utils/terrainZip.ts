export interface TerrainFile { name: string; data: Uint8Array }

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ZIP STORE avoids a compression dependency; all filenames are generated ASCII constants.
export function terrainZip(files: TerrainFile[]): Uint8Array {
  const encoder = new TextEncoder();
  const entries = files.map(file => ({ ...file, nameBytes: encoder.encode(file.name), crc: crc32(file.data) }));
  const localSize = entries.reduce((n, e) => n + 30 + e.nameBytes.length + e.data.length, 0);
  const centralSize = entries.reduce((n, e) => n + 46 + e.nameBytes.length, 0);
  const result = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(result.buffer);
  const u16 = (p: number, v: number) => view.setUint16(p, v, true);
  const u32 = (p: number, v: number) => view.setUint32(p, v, true);
  let offset = 0, central = localSize;
  for (const e of entries) {
    u32(offset, 0x04034b50); u16(offset + 4, 20); u16(offset + 12, 33);
    u32(offset + 14, e.crc); u32(offset + 18, e.data.length); u32(offset + 22, e.data.length);
    u16(offset + 26, e.nameBytes.length);
    result.set(e.nameBytes, offset + 30);
    result.set(e.data, offset + 30 + e.nameBytes.length);
    u32(central, 0x02014b50); u16(central + 4, 20); u16(central + 6, 20); u16(central + 14, 33);
    u32(central + 16, e.crc); u32(central + 20, e.data.length); u32(central + 24, e.data.length);
    u16(central + 28, e.nameBytes.length); u32(central + 42, offset);
    result.set(e.nameBytes, central + 46);
    offset += 30 + e.nameBytes.length + e.data.length;
    central += 46 + e.nameBytes.length;
  }
  u32(central, 0x06054b50); u16(central + 8, entries.length); u16(central + 10, entries.length);
  u32(central + 12, centralSize); u32(central + 16, localSize);
  return result;
}
