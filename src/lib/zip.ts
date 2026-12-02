// A minimal ZIP writer (method 0 = stored, no compression): PNG and JPEG are already compressed, so a
// stored archive is as small as a deflated one. No dependency; opens with every phone and desktop unzipper.
export type ZipEntry = { name: string; data: Uint8Array; at?: Date };

let TABLE: Uint32Array | null = null;
export function crc32(d: Uint8Array): number {
  if (!TABLE) {
    TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = TABLE[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** file names inside the archive: no folders climbing out, no characters Windows refuses */
export const safeName = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').slice(0, 120) || 'file';

export function zipBytes(entries: ZipEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const seen = new Set<string>();
  const files = entries.map((e) => {
    let name = safeName(e.name);
    for (let i = 2; seen.has(name); i++) name = safeName(e.name).replace(/(\.[^.]*)?$/, `-${i}$1`);
    seen.add(name);
    const at = e.at || new Date();
    return {
      name: enc.encode(name), data: e.data, crc: crc32(e.data),
      time: (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
      date: ((Math.max(1980, at.getFullYear()) - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
    };
  });
  const size = files.reduce((s, f) => s + 30 + f.name.length + f.data.length + 46 + f.name.length, 22);
  const out = new Uint8Array(size); const v = new DataView(out.buffer);
  let p = 0; const offs: number[] = [];
  for (const f of files) {
    offs.push(p);
    v.setUint32(p, 0x04034b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 0x0800, true); // UTF-8 names
    v.setUint16(p + 8, 0, true); v.setUint16(p + 10, f.time, true); v.setUint16(p + 12, f.date, true);
    v.setUint32(p + 14, f.crc, true); v.setUint32(p + 18, f.data.length, true); v.setUint32(p + 22, f.data.length, true);
    v.setUint16(p + 26, f.name.length, true); v.setUint16(p + 28, 0, true);
    out.set(f.name, p + 30); out.set(f.data, p + 30 + f.name.length);
    p += 30 + f.name.length + f.data.length;
  }
  const cd = p;
  files.forEach((f, i) => {
    v.setUint32(p, 0x02014b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 20, true); v.setUint16(p + 8, 0x0800, true);
    v.setUint16(p + 10, 0, true); v.setUint16(p + 12, f.time, true); v.setUint16(p + 14, f.date, true);
    v.setUint32(p + 16, f.crc, true); v.setUint32(p + 20, f.data.length, true); v.setUint32(p + 24, f.data.length, true);
    v.setUint16(p + 28, f.name.length, true); // extra, comment, disk, internal attrs = 0
    v.setUint32(p + 38, 0, true); v.setUint32(p + 42, offs[i], true);
    out.set(f.name, p + 46);
    p += 46 + f.name.length;
  });
  v.setUint32(p, 0x06054b50, true); v.setUint16(p + 8, files.length, true); v.setUint16(p + 10, files.length, true);
  v.setUint32(p + 12, p - cd, true); v.setUint32(p + 16, cd, true);
  return out;
}

export const zipBlob = (entries: ZipEntry[]) => new Blob([zipBytes(entries) as unknown as BlobPart], { type: 'application/zip' });

/** the bytes behind a data: URL (base64 or percent-encoded) */
export function dataUrlBytes(url: string): Uint8Array {
  const i = url.indexOf(','); const head = url.slice(0, i); const body = url.slice(i + 1);
  if (/;base64/i.test(head)) { const bin = atob(body); const out = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k); return out; }
  return new TextEncoder().encode(decodeURIComponent(body));
}
