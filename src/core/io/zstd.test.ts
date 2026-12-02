import { constants, zstdCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { zstdDecompress, ZstdError } from './zstd';


// The reference encoder is Node's own zstd: every stream it writes must decode to the original bytes.
const words = ['alpha', 'beta', 'gamma', 'delta', 'moveto', 'lineto', 'curveto', '0.123', '45.67', 'closepath', 'fill', 'stroke'];
const generator = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const rnd = generator(7);
const text = (n: number, numbers = false) => Buffer.from(Array.from({ length: n }, () => (words[Math.floor(rnd() * words.length)] as string) + (numbers ? (rnd() * 1000).toFixed(2) : '')).join(' '));

const cases: Record<string, Buffer> = {
  empty: Buffer.alloc(0),
  'one byte': Buffer.from('a'),
  'a run (RLE and overlapping matches)': Buffer.alloc(1000, 65),
  'short text': text(200),
  'text with repeats': text(4000),
  'several blocks': text(25000, true), // about 250 KB: more than one 128 KB block
  'incompressible bytes': Buffer.from(Array.from({ length: 5000 }, () => Math.floor(rnd() * 256))),
};

describe('zstd decoder', () => {
  for (const [name, data] of Object.entries(cases)) {
    for (const level of [1, 3, 19]) {
      it(`${name} (level ${level})`, { timeout: 60_000 }, () => {
        const packed = zstdCompressSync(data, { params: { [constants.ZSTD_c_compressionLevel]: level } });
        expect(Buffer.from(zstdDecompress(new Uint8Array(packed)))).toEqual(data);
      });
    }
  }

  it('rejects data that is not a Zstandard frame', () => {
    expect(() => zstdDecompress(Uint8Array.of(1, 2, 3, 4, 5, 6))).toThrow(ZstdError);
  });

  it('refuses to inflate past the size limit', () => {
    const packed = zstdCompressSync(Buffer.alloc(100000, 1));
    expect(() => zstdDecompress(new Uint8Array(packed), 1000)).toThrow(/too large/);
  });
});
