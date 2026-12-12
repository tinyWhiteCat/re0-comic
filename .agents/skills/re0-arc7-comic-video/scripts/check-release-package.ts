import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const covers = [
  { name: '封面_4x3.png', width: 1280, height: 960 },
  { name: '封面_16x9.png', width: 1280, height: 720 },
];
const copyName = '发布文案.txt';
const storyboardName = '最终分镜稿.pdf';
const names = [...covers.map(cover => cover.name), copyName, storyboardName];
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const youtubePattern = /youtube|youtu\.be/i;
const bilibiliTitlePattern = /^Re0帝国篇解说 第\d{2}[A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*节｜\S+/m;

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = crcTable[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

type ZipEntry = {
  name: string;
  method: number;
  flags: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  versionMadeBy: number;
  externalAttributes: number;
};

function findEndOfCentralDirectory(buffer: Buffer): number {
  const minEocdSize = 22;
  if (buffer.length < minEocdSize) throw Error('无法读取 ZIP 目录。');
  const maxComment = 0xffff;
  const start = Math.max(0, buffer.length - minEocdSize - maxComment);
  for (let offset = buffer.length - minEocdSize; offset >= start; offset--) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) {
      const commentLength = buffer.readUInt16LE(offset + 20);
      if (offset + minEocdSize + commentLength === buffer.length) return offset;
    }
  }
  throw Error('无法读取 ZIP 目录。');
}

function parseCentralDirectory(buffer: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(buffer);
  const diskNumber = buffer.readUInt16LE(eocd + 4);
  const cdDisk = buffer.readUInt16LE(eocd + 6);
  const diskEntries = buffer.readUInt16LE(eocd + 8);
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  const cdSize = buffer.readUInt32LE(eocd + 12);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (diskNumber !== 0 || cdDisk !== 0 || diskEntries !== totalEntries || cdOffset + cdSize > eocd) {
    throw Error('无法读取 ZIP 目录。');
  }
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const entries: ZipEntry[] = [];
  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > cdOffset + cdSize || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw Error('无法读取 ZIP 目录。');
    }
    const versionMadeBy = buffer.readUInt16LE(cursor + 4);
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const externalAttributes = buffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const next = cursor + 46 + nameLen + extraLen + commentLen;
    if (next > cdOffset + cdSize) throw Error('无法读取 ZIP 目录。');
    let name: string;
    try {
      name = utf8.decode(buffer.subarray(cursor + 46, cursor + 46 + nameLen));
    } catch {
      throw Error('ZIP 条目文件名必须使用 UTF-8 编码。');
    }
    entries.push({
      name, method, flags, crc, compressedSize, uncompressedSize,
      localHeaderOffset, versionMadeBy, externalAttributes,
    });
    cursor = next;
  }
  if (cursor !== cdOffset + cdSize) throw Error('无法读取 ZIP 目录。');
  return entries;
}

function isRegularFile(entry: ZipEntry): boolean {
  if (entry.name.endsWith('/')) return false;
  // DOS directory bit (bit 4 of low byte).
  if ((entry.externalAttributes & 0x10) !== 0) return false;
  const hostOs = entry.versionMadeBy >> 8;
  // Unix (3) or macOS Darwin (19) stores stat mode in upper 16 bits.
  if (hostOs === 3 || hostOs === 19) {
    const unixType = (entry.externalAttributes >>> 16) & 0xf000;
    // 0 means permission bits only (no S_IFMT set); 0x8000 is S_IFREG.
    if (unixType !== 0 && unixType !== 0x8000) return false;
  }
  return true;
}

function extractEntry(buffer: Buffer, entry: ZipEntry): Buffer {
  if ((entry.flags & 0x1) !== 0) {
    throw Error('ZIP 完整性检查失败，请检查文件是否完整、可正常解压。');
  }
  const offset = entry.localHeaderOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) {
    throw Error('ZIP 完整性检查失败，请检查文件是否完整、可正常解压。');
  }
  const nameLen = buffer.readUInt16LE(offset + 26);
  const extraLen = buffer.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buffer.length) {
    throw Error('ZIP 完整性检查失败，请检查文件是否完整、可正常解压。');
  }
  const localName = buffer.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
  if (localName !== entry.name) {
    throw Error('ZIP 完整性检查失败，请检查文件是否完整、可正常解压。');
  }
  const compressed = buffer.subarray(dataStart, dataEnd);
  let payload: Buffer;
  try {
    if (entry.method === 0) payload = compressed;
    else if (entry.method === 8) payload = inflateRawSync(compressed);
    else throw Error('Unsupported compression method');
  } catch {
    throw Error('ZIP 完整性检查失败，请检查文件是否完整、可正常解压。');
  }
  if (payload.length !== entry.uncompressedSize || crc32(payload) !== entry.crc) {
    throw Error('ZIP 完整性检查失败，请检查文件是否完整、可正常解压。');
  }
  return payload;
}

function checkCover(payload: Buffer, cover: (typeof covers)[number]) {
  if (payload.length < 33 || !payload.subarray(0, 8).equals(pngSignature) ||
    payload.readUInt32BE(8) !== 13 || payload.toString('ascii', 12, 16) !== 'IHDR') {
    throw Error(`${cover.name} 缺少有效的 PNG 文件头。`);
  }
  if (payload.readUInt32BE(16) !== cover.width || payload.readUInt32BE(20) !== cover.height) {
    throw Error(`${cover.name} 的尺寸应为 ${cover.width}×${cover.height}。`);
  }
}

function checkCopy(payload: Buffer, strictBilibili: boolean) {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(payload);
  } catch {
    throw Error(`${copyName} 应使用 UTF-8 编码。`);
  }
  if (!text.replace(/^\uFEFF/, '').trim()) throw Error(`${copyName} 不能为空。`);
  if (youtubePattern.test(text)) throw Error(`${copyName} 含有 YouTube 名称或链接，请移除平台专用内容。`);
  if (strictBilibili && !bilibiliTitlePattern.test(text)) {
    throw Error(`${copyName} 缺少符合规格的 B站标题（Re0帝国篇解说 第{节号}节｜…）。`);
  }
}

export type ReleasePackageOptions = {
  strictBilibili?: boolean;
};

export async function checkReleasePackage(file: string, options: ReleasePackageOptions = {}) {
  const archive = path.resolve(file);
  const buffer = await readFile(archive);
  const entries = parseCentralDirectory(buffer);
  const entryNames = entries.map(entry => entry.name);
  if (entryNames.length !== names.length || names.some(name => !entryNames.includes(name))) {
    throw Error(`ZIP 根目录必须各有一份 ${names.join('、')}，请移除其他条目。`);
  }
  if (entries.some(entry => !isRegularFile(entry))) {
    throw Error('发布包的条目必须是普通文件。');
  }
  const byName = new Map<string, Buffer>();
  for (const entry of entries) {
    byName.set(entry.name, extractEntry(buffer, entry));
  }
  for (const cover of covers) checkCover(byName.get(cover.name)!, cover);
  checkCopy(byName.get(copyName)!, Boolean(options.strictBilibili));
  const storyboard = byName.get(storyboardName)!;
  if (storyboard.length < 8 || !/^%PDF-\d\.\d$/.test(storyboard.subarray(0, 8).toString('ascii'))) {
    throw Error(`${storyboardName} 缺少有效的 PDF 文件头。`);
  }
  const checks = [
    'ZIP 条目与 CRC',
    'PNG 文件头与尺寸',
    '非空 UTF-8 文案及 YouTube 名称与链接检查',
    ...(options.strictBilibili ? ['B站标题前缀与节号格式检查'] : []),
    'PDF 文件头',
  ];
  return {
    passed: true,
    entries: names,
    checks,
    manualReview: ['B站标题、简介和 tags', '必要署名与许可', '最终分镜稿完整度、批准版本与 SHA-256'],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const strictBilibili = args.includes('--strict-bilibili');
  const positional = args.filter(arg => arg !== '--strict-bilibili');
  if (positional.length !== 1 || args.includes('--help') || positional[0]!.startsWith('--')) {
    console.log('用法：npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-release-package.ts [--strict-bilibili] <发布包.zip>');
    if (!args.includes('--help')) process.exitCode = 1;
  } else {
    checkReleasePackage(positional[0]!, { strictBilibili }).then(report => console.log(JSON.stringify(report, null, 2))).catch(error => {
      console.error(error instanceof Error ? error.message : '无法检查发布包。');
      process.exitCode = 1;
    });
  }
}
