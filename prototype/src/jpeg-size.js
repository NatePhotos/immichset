/**
 * Width and height from a JPEG's SOF marker. Works on a Node Buffer or a browser Uint8Array, so the gallery app,
 * the photo scripts and the settings page all read sizes the same way. Throws if the bytes aren't a JPEG it can read.
 */
export function jpegSize(buf) {
  const u16 = (i) => (buf[i] << 8) | buf[i + 1];
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('not a JPEG');
  let i = 2;
  while (i + 8 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: u16(i + 5), w: u16(i + 7) };
    i += 2 + u16(i + 2);
  }
  throw new Error('no SOF marker');
}
