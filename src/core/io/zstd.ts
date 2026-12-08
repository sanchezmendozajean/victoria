// A small Zstandard decoder (RFC 8878): frames, raw / RLE / compressed blocks, Huffman-coded literals and FSE-coded
// sequences. No dictionaries. Illustrator keeps the native data of an EPS in a Zstandard stream; this reads it.

export class ZstdError extends Error {}

const fail = (message: string): never => {
  throw new ZstdError(message);
};

/** Reads a bit stream backwards from its last byte (the highest set bit of the last byte marks where the data starts). */
class BackBits {
  private pos: number;
  constructor(
    private readonly d: Uint8Array,
    private readonly start: number,
    private readonly end: number,
  ) {
    if (end <= start) fail('empty bit stream');
    const last = d[end - 1] as number;
    if (last === 0) fail('bit stream without end mark');
    this.pos = (end - 1 - start) * 8 + (31 - Math.clz32(last));
  }

  get left(): number {
    return this.pos;
  }

  /** The next `n` bits (n ≤ 32) without consuming them; bits before the start of the stream read as zero. */
  peek(n: number): number {
    if (n === 0) return 0;
    const lo = this.pos - n;
    const byte = lo >> 3; // arithmetic shift: floors for negative positions too
    const off = lo & 7;
    const d = this.d;
    const base = this.start + byte;
    let low: number;
    let high: number;
    if (byte >= 0 && base + 4 < this.end) {
      low = ((d[base] as number) | ((d[base + 1] as number) << 8) | ((d[base + 2] as number) << 16) | ((d[base + 3] as number) << 24)) >>> 0;
      high = d[base + 4] as number;
    } else {
      const at = (k: number) => (byte + k >= 0 && this.start + byte + k < this.end ? (d[this.start + byte + k] as number) : 0);
      low = (at(0) | (at(1) << 8) | (at(2) << 16) | (at(3) << 24)) >>> 0;
      high = at(4);
    }
    const v = off === 0 ? low : ((low >>> off) | (high << (32 - off))) >>> 0;
    return n === 32 ? v : (v & ((1 << n) - 1)) >>> 0;
  }

  skip(n: number): void {
    this.pos -= n;
  }

  read(n: number): number {
    const v = this.peek(n);
    this.pos -= n;
    return v;
  }
}

// ── FSE ──

interface Fse {
  al: number;
  sym: Uint16Array;
  nb: Uint8Array;
  base: Uint32Array;
}

/** Builds the decoding table of a normalized distribution (`-1` marks a symbol of probability below one). */
function buildFse(counts: readonly number[], al: number): Fse {
  const size = 1 << al;
  const sym = new Uint16Array(size);
  const nb = new Uint8Array(size);
  const base = new Uint32Array(size);
  const next = new Array<number>(counts.length).fill(0);
  let high = size - 1;
  counts.forEach((c, s) => {
    if (c === -1) {
      sym[high--] = s;
      next[s] = 1;
    } else next[s] = c;
  });
  const step = (size >> 1) + (size >> 3) + 3;
  let position = 0;
  counts.forEach((c, s) => {
    for (let i = 0; i < c; i++) {
      sym[position] = s;
      do position = (position + step) & (size - 1);
      while (position > high);
    }
  });
  for (let u = 0; u < size; u++) {
    const s = sym[u] as number;
    const n = next[s] as number;
    next[s] = n + 1;
    const bits = al - (31 - Math.clz32(n));
    nb[u] = bits;
    base[u] = (n << bits) - size;
  }
  return { al, sym, nb, base };
}

/** Reads the description of an FSE table that starts at `p`; returns it and the offset after it. */
function readFseTable(d: Uint8Array, p: number, maxSymbol: number, maxLog: number): { table: Fse; end: number } {
  let bitPos = 0;
  const peek = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++) v += ((((d[p + ((bitPos + i) >> 3)] ?? 0) >> ((bitPos + i) & 7)) & 1) as number) * 2 ** i;
    return v;
  };
  const al = peek(4) + 5;
  bitPos += 4;
  if (al > maxLog) fail('FSE accuracy too high');
  let remaining = (1 << al) + 1;
  let threshold = 1 << al;
  let nbBits = al + 1;
  const counts: number[] = [];
  let previousZero = false;
  while (remaining > 1 && counts.length <= maxSymbol) {
    if (previousZero) {
      let repeat: number;
      do {
        repeat = peek(2);
        bitPos += 2;
        for (let i = 0; i < repeat; i++) counts.push(0);
      } while (repeat === 3);
      if (counts.length > maxSymbol) break;
    }
    const max = 2 * threshold - 1 - remaining;
    const v = peek(nbBits);
    let count: number;
    if ((v & (threshold - 1)) < max) {
      count = v & (threshold - 1);
      bitPos += nbBits - 1;
    } else {
      count = v & (2 * threshold - 1);
      if (count >= threshold) count -= max;
      bitPos += nbBits;
    }
    count -= 1;
    remaining -= Math.abs(count);
    counts.push(count);
    previousZero = count === 0;
    while (remaining < threshold) {
      nbBits--;
      threshold >>= 1;
    }
  }
  if (remaining !== 1) fail('bad FSE distribution');
  return { table: buildFse(counts, al), end: p + Math.ceil(bitPos / 8) };
}

const rleTable = (symbol: number): Fse => ({ al: 0, sym: Uint16Array.of(symbol), nb: Uint8Array.of(0), base: Uint32Array.of(0) });

const LL_DEFAULT = [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1];
const ML_DEFAULT = [1, 4, 3, 2, 2, 2, 2, 2, 2, ...new Array<number>(37).fill(1), ...new Array<number>(7).fill(-1)];
const OF_DEFAULT = [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1];

const LL_BASE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const LL_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ML_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37, 39, 41, 43, 47, 51, 59, 67, 83, 99, 131, 259, 515, 1027, 2051, 4099, 8195, 16387, 32771, 65539,
];
const ML_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

// ── Huffman ──

interface Huffman {
  maxBits: number;
  sym: Uint8Array;
  nb: Uint8Array;
}

function readHuffman(d: Uint8Array, p: number): { table: Huffman; end: number } {
  const header = d[p] as number;
  let weights: number[] = [];
  let end: number;
  if (header >= 128) {
    const n = header - 127;
    for (let i = 0; i < n; i++) {
      const b = d[p + 1 + (i >> 1)] as number;
      weights.push(i % 2 === 0 ? b >> 4 : b & 15);
    }
    end = p + 1 + Math.ceil(n / 2);
  } else {
    end = p + 1 + header;
    const { table, end: bitsStart } = readFseTable(d, p + 1, 255, 6);
    const bb = new BackBits(d, bitsStart, end);
    let s1 = bb.read(table.al);
    let s2 = bb.read(table.al);
    for (;;) {
      weights.push(table.sym[s1] as number);
      if (bb.left < (table.nb[s1] as number)) {
        weights.push(table.sym[s2] as number);
        break;
      }
      s1 = (table.base[s1] as number) + bb.read(table.nb[s1] as number);
      weights.push(table.sym[s2] as number);
      if (bb.left < (table.nb[s2] as number)) {
        weights.push(table.sym[s1] as number);
        break;
      }
      s2 = (table.base[s2] as number) + bb.read(table.nb[s2] as number);
      if (weights.length > 255) fail('too many Huffman weights');
    }
  }
  let sum = 0;
  for (const w of weights) if (w > 0) sum += 2 ** (w - 1);
  if (sum === 0) fail('empty Huffman table');
  const maxBits = 31 - Math.clz32(sum) + 1;
  if (maxBits > 11) fail('Huffman code too long');
  const rest = 2 ** maxBits - sum;
  if (rest <= 0 || (rest & (rest - 1)) !== 0) fail('bad Huffman weights');
  weights = [...weights, 31 - Math.clz32(rest) + 1];
  const size = 1 << maxBits;
  const sym = new Uint8Array(size);
  const nb = new Uint8Array(size);
  let at = 0;
  for (let w = 1; w <= maxBits; w++) {
    for (let s = 0; s < weights.length; s++) {
      if (weights[s] !== w) continue;
      const run = 1 << (w - 1);
      sym.fill(s, at, at + run);
      nb.fill(maxBits + 1 - w, at, at + run);
      at += run;
    }
  }
  return { table: { maxBits, sym, nb }, end };
}

function huffmanStream(d: Uint8Array, start: number, end: number, h: Huffman, out: Uint8Array, at: number, count: number): void {
  const bb = new BackBits(d, start, end);
  for (let i = 0; i < count; i++) {
    const code = bb.peek(h.maxBits);
    out[at + i] = h.sym[code] as number;
    bb.skip(h.nb[code] as number);
  }
}

// ── Frames and blocks ──

export function zstdDecompress(input: Uint8Array, maxSize = 1 << 29): Uint8Array {
  let out = new Uint8Array(Math.min(Math.max(input.length * 4, 1 << 16), maxSize));
  let n = 0;
  const grow = (extra: number) => {
    if (n + extra > maxSize) fail('output too large');
    if (n + extra <= out.length) return;
    const bigger = new Uint8Array(Math.min(Math.max(out.length * 2, n + extra), maxSize));
    bigger.set(out.subarray(0, n));
    out = bigger;
  };
  const u32 = (o: number) => ((input[o] as number) | ((input[o + 1] as number) << 8) | ((input[o + 2] as number) << 16) | ((input[o + 3] as number) << 24)) >>> 0;

  let p = 0;
  while (p + 4 <= input.length) {
    const magic = u32(p);
    if ((magic & 0xfffffff0) >>> 0 === 0x184d2a50) {
      p += 8 + u32(p + 4); // skippable frame
      continue;
    }
    if (magic !== 0xfd2fb528) fail('not a Zstandard frame');
    p += 4;
    const fhd = input[p++] as number;
    const singleSegment = (fhd & 0x20) !== 0;
    const checksum = (fhd & 0x04) !== 0;
    const dictBytes = [0, 1, 2, 4][fhd & 3] as number;
    const fcsFlag = fhd >> 6;
    if (!singleSegment) p++; // window descriptor
    if (dictBytes > 0) fail('dictionaries are not supported');
    p += fcsFlag === 0 ? (singleSegment ? 1 : 0) : [0, 2, 4, 8][fcsFlag] as number;

    // State that persists between the blocks of a frame.
    let huffman: Huffman | null = null;
    let tables: { ll: Fse; of: Fse; ml: Fse } | null = null;
    const history = [1, 4, 8];
    const frameStart = n;

    for (let last = false; !last; ) {
      const bh = (input[p] as number) | ((input[p + 1] as number) << 8) | ((input[p + 2] as number) << 16);
      p += 3;
      last = (bh & 1) === 1;
      const type = (bh >> 1) & 3;
      const size = bh >> 3;
      if (type === 0) {
        grow(size);
        out.set(input.subarray(p, p + size), n);
        n += size;
        p += size;
        continue;
      }
      if (type === 1) {
        grow(size);
        out.fill(input[p] as number, n, n + size);
        n += size;
        p += 1;
        continue;
      }
      if (type === 3) fail('reserved block type');

      // ── Compressed block ──
      const blockEnd = p + size;
      const b0 = input[p] as number;
      const litType = b0 & 3;
      const sizeFormat = (b0 >> 2) & 3;
      let literals: Uint8Array;
      if (litType <= 1) {
        let regen: number;
        if (sizeFormat === 0 || sizeFormat === 2) {
          regen = b0 >> 3;
          p += 1;
        } else if (sizeFormat === 1) {
          regen = (b0 >> 4) | ((input[p + 1] as number) << 4);
          p += 2;
        } else {
          regen = (b0 >> 4) | ((input[p + 1] as number) << 4) | ((input[p + 2] as number) << 12);
          p += 3;
        }
        if (litType === 0) {
          literals = input.subarray(p, p + regen);
          p += regen;
        } else {
          literals = new Uint8Array(regen).fill(input[p] as number);
          p += 1;
        }
      } else {
        const bits = (input[p] as number) | ((input[p + 1] as number) << 8) | ((input[p + 2] as number) << 16) | ((input[p + 3] as number) << 24) | 0;
        const wide = sizeFormat === 0 ? 10 : sizeFormat === 1 ? 10 : sizeFormat === 2 ? 14 : 18;
        const streams = sizeFormat === 0 ? 1 : 4;
        const headerBytes = sizeFormat <= 1 ? 3 : sizeFormat === 2 ? 4 : 5;
        const fiveth = sizeFormat === 3 ? (input[p + 4] as number) : 0;
        const merged = (bits >>> 4) + (sizeFormat === 3 ? fiveth * 2 ** 28 : 0);
        const regen = merged % 2 ** wide;
        const compressed = Math.floor(merged / 2 ** wide) % 2 ** wide;
        p += headerBytes;
        const dataEnd = p + compressed;
        if (litType === 2) {
          const t = readHuffman(input, p);
          huffman = t.table;
          p = t.end;
        } else if (!huffman) fail('treeless literals without a table');
        const h = huffman as Huffman;
        literals = new Uint8Array(regen);
        if (streams === 1) huffmanStream(input, p, dataEnd, h, literals, 0, regen);
        else {
          const s1 = (input[p] as number) | ((input[p + 1] as number) << 8);
          const s2 = (input[p + 2] as number) | ((input[p + 3] as number) << 8);
          const s3 = (input[p + 4] as number) | ((input[p + 5] as number) << 8);
          const each = Math.ceil(regen / 4);
          const a = p + 6;
          const b = a + s1;
          const c = b + s2;
          const e = c + s3;
          huffmanStream(input, a, b, h, literals, 0, each);
          huffmanStream(input, b, c, h, literals, each, each);
          huffmanStream(input, c, e, h, literals, each * 2, each);
          huffmanStream(input, e, dataEnd, h, literals, each * 3, regen - each * 3);
        }
        p = dataEnd;
      }

      // Sequences
      let count = input[p++] as number;
      if (count === 0) {
        grow(literals.length);
        out.set(literals, n);
        n += literals.length;
        p = blockEnd;
        continue;
      }
      if (count >= 255) {
        count = (input[p] as number) + ((input[p + 1] as number) << 8) + 0x7f00;
        p += 2;
      } else if (count >= 128) {
        count = ((count - 128) << 8) + (input[p] as number);
        p += 1;
      }
      const modes = input[p++] as number;
      const pick = (mode: number, defaults: readonly number[], defaultLog: number, maxSymbol: number, maxLog: number, previous: Fse | undefined): Fse => {
        if (mode === 0) return buildFse(defaults, defaultLog);
        if (mode === 1) return rleTable(input[p++] as number);
        if (mode === 2) {
          const r = readFseTable(input, p, maxSymbol, maxLog);
          p = r.end;
          return r.table;
        }
        return previous ?? fail('repeated table without a previous one');
      };
      const ll = pick(modes >> 6, LL_DEFAULT, 6, 35, 9, tables?.ll);
      const of = pick((modes >> 4) & 3, OF_DEFAULT, 5, 31, 8, tables?.of);
      const ml = pick((modes >> 2) & 3, ML_DEFAULT, 6, 52, 9, tables?.ml);
      tables = { ll, of, ml };

      const bb = new BackBits(input, p, blockEnd);
      let sLL = bb.read(ll.al);
      let sOF = bb.read(of.al);
      let sML = bb.read(ml.al);
      let lit = 0;
      for (let i = 0; i < count; i++) {
        const ofCode = of.sym[sOF] as number;
        const mlCode = ml.sym[sML] as number;
        const llCode = ll.sym[sLL] as number;
        const ofValue = 2 ** ofCode + bb.read(ofCode);
        const matchLen = (ML_BASE[mlCode] as number) + bb.read(ML_BITS[mlCode] as number);
        const litLen = (LL_BASE[llCode] as number) + bb.read(LL_BITS[llCode] as number);
        if (i < count - 1) {
          sLL = (ll.base[sLL] as number) + bb.read(ll.nb[sLL] as number);
          sML = (ml.base[sML] as number) + bb.read(ml.nb[sML] as number);
          sOF = (of.base[sOF] as number) + bb.read(of.nb[sOF] as number);
        }
        let offset: number;
        if (ofValue > 3) {
          offset = ofValue - 3;
          history[2] = history[1] as number;
          history[1] = history[0] as number;
          history[0] = offset;
        } else {
          const idx = ofValue - 1 + (litLen === 0 ? 1 : 0);
          if (idx === 0) offset = history[0] as number;
          else if (idx === 1) {
            offset = history[1] as number;
            history[1] = history[0] as number;
            history[0] = offset;
          } else if (idx === 2) {
            offset = history[2] as number;
            history[2] = history[1] as number;
            history[1] = history[0] as number;
            history[0] = offset;
          } else {
            offset = (history[0] as number) - 1;
            history[2] = history[1] as number;
            history[1] = history[0] as number;
            history[0] = offset;
          }
        }
        if (offset <= 0 || lit + litLen > literals.length) fail('corrupt sequence');
        grow(litLen + matchLen);
        if (litLen < 32) for (let k = 0; k < litLen; k++) out[n + k] = literals[lit + k] as number;
        else out.set(literals.subarray(lit, lit + litLen), n);
        n += litLen;
        lit += litLen;
        if (offset > n - frameStart) fail('offset beyond the start of the frame');
        if (offset >= matchLen && matchLen >= 32) out.copyWithin(n, n - offset, n - offset + matchLen);
        else for (let k = 0; k < matchLen; k++) out[n + k] = out[n + k - offset] as number;
        n += matchLen;
      }
      const tail = literals.length - lit;
      grow(tail);
      out.set(literals.subarray(lit), n);
      n += tail;
      p = blockEnd;
    }
    if (checksum) p += 4;
  }
  return out.slice(0, n);
}
