import { gunzipSync, strFromU8 } from 'fflate';
import JSZip from 'jszip';
import type { TexFiles } from './latex';

const TEXT_FILE = /\.(tex|bbl|bib|sty|cls|txt|md|ltx)$/i;

function isGzip(b: Uint8Array) {
  return b[0] === 0x1f && b[1] === 0x8b;
}
function isZip(b: Uint8Array) {
  return b[0] === 0x50 && b[1] === 0x4b;
}
function isTar(b: Uint8Array) {
  return b.length > 262 && strFromU8(b.subarray(257, 262)) === 'ustar';
}

/** Minimal POSIX/GNU tar reader: returns the text files (LaTeX sources) by path. */
export function untar(b: Uint8Array): TexFiles {
  const files: TexFiles = {};
  let off = 0;
  let longName: string | null = null;
  while (off + 512 <= b.length) {
    const header = b.subarray(off, off + 512);
    if (header.every((x) => x === 0)) break;
    const field = (s: number, n: number) => strFromU8(header.subarray(s, s + n)).replace(/\0.*$/s, '');
    let name = field(0, 100);
    const prefix = field(345, 155);
    if (prefix) name = `${prefix}/${name}`;
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    const data = b.subarray(off + 512, off + 512 + size);
    if (type === 'L') longName = strFromU8(data).replace(/\0.*$/s, '');
    else {
      if (longName) name = longName;
      longName = null;
      if ((type === '0' || type === '\0') && TEXT_FILE.test(name)) files[name.replace(/^\.\//, '')] = strFromU8(data);
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/**
 * Unpack a LaTeX source bundle: arXiv "Download source" (.tar.gz, or a single gzipped .tex),
 * .tgz, .tar or .zip. Returns null if the bytes are not an archive we understand.
 */
export async function extractSources(data: ArrayBuffer): Promise<TexFiles | null> {
  let b = new Uint8Array(data);
  if (isGzip(b)) {
    b = gunzipSync(b);
    if (!isTar(b)) return { 'main.tex': strFromU8(b) }; // arXiv sends single-file sources as plain gzip
  }
  if (isTar(b)) return untar(b);
  if (isZip(b)) {
    const zip = await JSZip.loadAsync(b);
    const files: TexFiles = {};
    for (const [path, entry] of Object.entries(zip.files)) {
      if (!entry.dir && TEXT_FILE.test(path) && !path.startsWith('__MACOSX/')) files[path] = await entry.async('string');
    }
    return files;
  }
  return null;
}
