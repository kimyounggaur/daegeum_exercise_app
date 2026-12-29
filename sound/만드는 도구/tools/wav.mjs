import fs from 'node:fs';
// 실수 표본을 WAV로 쓴다. bits: 16, 24(정수) 또는 32(실수). ch: 채널 배열
export function writeWav(path, ch, rate, bits = 32, ditherSeed = 0) {
  const n = ch[0].length, nc = ch.length, bps = bits / 8, data = Buffer.alloc(n * nc * bps), head = Buffer.alloc(44);
  let s = ditherSeed | 0 || 12345; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
    const v = ch[c][i], o = (i * nc + c) * bps;
    if (bits === 32) data.writeFloatLE(v, o);
    else { const q = bits === 16 ? 32767 : 8388607, d = bits === 16 ? (rnd() - rnd()) : 0; const x = Math.max(-q - 1, Math.min(q, Math.round(v * q + d))); if (bits === 16) data.writeInt16LE(x, o); else data.writeIntLE(x, o, 3); }
  }
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(bits === 32 ? 3 : 1, 20); head.writeUInt16LE(nc, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * nc * bps, 28); head.writeUInt16LE(nc * bps, 32); head.writeUInt16LE(bits, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  fs.writeFileSync(path, Buffer.concat([head, data]));
}
