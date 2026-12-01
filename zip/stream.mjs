/* A store-only ZIP made as it is read, for sending straight on somewhere without keeping a copy (see
   writer.mjs for the one that writes to disk). Nothing can be gone back to, so each entry's checksum follows
   its data in a data descriptor. The sizes are known beforehand and are written in the entry's own header too,
   which unzip tools handle far better than zeros; an entry of 4 GB or more uses ZIP64.

   Pull-based: a piece of a source is read only when the reader asks for more, so memory stays flat. A source
   that is shorter or longer than it said ends the stream with an error, before the zip's index is written,
   so a short copy can never look like a whole one. */
import { crc32 } from 'node:zlib';

const U32 = 0xFFFFFFFF;

function dosTime(d) {
  const y = Math.max(1980, d.getFullYear());
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
           date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

function localHeader(e) {
  const x = e.z64 ? 20 : 0;
  const h = Buffer.alloc(30 + e.nameBuf.length + x);
  h.writeUInt32LE(0x04034b50, 0);
  h.writeUInt16LE(e.z64 ? 45 : 20, 4);
  h.writeUInt16LE(0x0808, 6);                 /* UTF-8 names; the checksum follows the data */
  h.writeUInt16LE(e.time, 10); h.writeUInt16LE(e.date, 12);
  h.writeUInt32LE(e.z64 ? U32 : e.size, 18); h.writeUInt32LE(e.z64 ? U32 : e.size, 22);
  h.writeUInt16LE(e.nameBuf.length, 26); h.writeUInt16LE(x, 28);
  e.nameBuf.copy(h, 30);
  if (e.z64) {
    const at = 30 + e.nameBuf.length;
    h.writeUInt16LE(0x0001, at); h.writeUInt16LE(16, at + 2);
    h.writeBigUInt64LE(BigInt(e.size), at + 4); h.writeBigUInt64LE(BigInt(e.size), at + 12);
  }
  return h;
}

function descriptor(e) {
  const d = Buffer.alloc(e.z64 ? 24 : 16);
  d.writeUInt32LE(0x08074b50, 0); d.writeUInt32LE(e.crc, 4);
  if (e.z64) { d.writeBigUInt64LE(BigInt(e.size), 8); d.writeBigUInt64LE(BigInt(e.size), 16); }
  else { d.writeUInt32LE(e.size, 8); d.writeUInt32LE(e.size, 12); }
  return d;
}

/* the index at the end; `cdStart` is where it begins */
function directory(entries, cdStart) {
  const parts = [];
  for (const e of entries) {
    const big = e.z64 || e.offset >= U32;
    const extra = Buffer.alloc(big ? 28 : 0);
    if (big) {
      extra.writeUInt16LE(0x0001, 0); extra.writeUInt16LE(24, 2);
      extra.writeBigUInt64LE(BigInt(e.size), 4); extra.writeBigUInt64LE(BigInt(e.size), 12);
      extra.writeBigUInt64LE(BigInt(e.offset), 20);
    }
    const h = Buffer.alloc(46);
    h.writeUInt32LE(0x02014b50, 0);
    h.writeUInt16LE(big ? 45 : 20, 4); h.writeUInt16LE(big ? 45 : 20, 6);
    h.writeUInt16LE(0x0808, 8);
    h.writeUInt16LE(e.time, 12); h.writeUInt16LE(e.date, 14);
    h.writeUInt32LE(e.crc ?? 0, 16);
    h.writeUInt32LE(big ? U32 : e.size, 20); h.writeUInt32LE(big ? U32 : e.size, 24);
    h.writeUInt16LE(e.nameBuf.length, 28); h.writeUInt16LE(extra.length, 30);
    h.writeUInt32LE(big ? U32 : e.offset, 42);
    parts.push(h, e.nameBuf, extra);
  }
  const cd = Buffer.concat(parts);
  const z64 = cdStart >= U32 || cd.length >= U32 || entries.length >= 0xFFFF;
  const tail = [cd];
  if (z64) {
    const r = Buffer.alloc(76);
    r.writeUInt32LE(0x06064b50, 0); r.writeBigUInt64LE(44n, 4);
    r.writeUInt16LE(45, 12); r.writeUInt16LE(45, 14);
    r.writeBigUInt64LE(BigInt(entries.length), 24); r.writeBigUInt64LE(BigInt(entries.length), 32);
    r.writeBigUInt64LE(BigInt(cd.length), 40); r.writeBigUInt64LE(BigInt(cdStart), 48);
    r.writeUInt32LE(0x07064b50, 56); r.writeBigUInt64LE(BigInt(cdStart + cd.length), 64); r.writeUInt32LE(1, 72);
    tail.push(r);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(z64 ? 0xFFFF : entries.length, 8); end.writeUInt16LE(z64 ? 0xFFFF : entries.length, 10);
  end.writeUInt32LE(z64 ? U32 : cd.length, 12); end.writeUInt32LE(z64 ? U32 : cdStart, 16);
  tail.push(end);
  return Buffer.concat(tail);
}

function plan(list, when) {
  const { time, date } = dosTime(when);
  let offset = 0;
  const entries = list.map(x => {
    const e = { nameBuf: Buffer.from(x.name, 'utf8'), size: x.size, open: x.open, z64: x.size >= U32, offset, time, date, crc: 0 };
    offset += 30 + e.nameBuf.length + (e.z64 ? 20 : 0) + e.size + (e.z64 ? 24 : 16);
    return e;
  });
  return { entries, cdStart: offset };
}

/* how long the finished zip will be, to check what arrived at the other end */
export function zipLength(list) {
  const { entries, cdStart } = plan(list, new Date(2000, 0, 1));
  return cdStart + directory(entries, cdStart).length;
}

/* list: [{ name, size, open: async () => async iterable of chunks }] */
export function zipStream(list, { when = new Date() } = {}) {
  const { entries, cdStart } = plan(list, when);
  async function* pieces() {
    for (const e of entries) {
      yield localHeader(e);
      let crc = 0, n = 0;
      for await (const chunk of await e.open()) {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        n += b.length;
        if (n > e.size) throw new Error('a file was longer than expected');
        crc = crc32(b, crc);
        if (b.length) yield b;
      }
      if (n !== e.size) throw new Error(`a file stopped at ${n} of ${e.size} bytes`);
      e.crc = crc >>> 0;
      yield descriptor(e);
    }
    yield directory(entries, cdStart);
  }
  const it = pieces();
  return new ReadableStream({
    async pull(c) { const r = await it.next(); if (r.done) c.close(); else c.enqueue(r.value); },
    async cancel() { await it.return(); },
  }, { highWaterMark: 0 });
}
