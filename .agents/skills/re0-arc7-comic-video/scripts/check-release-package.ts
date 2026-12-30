import { hash } from 'node:crypto';
import { lstat, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inflateRawSync } from 'node:zlib';

const covers = [
  { name: '封面_4x3.png', width: 1280, height: 960 },
  { name: '封面_16x9.png', width: 1280, height: 720 },
];
const copyName = '发布文案.txt';
const storyboardName = '最终分镜稿.pdf';
const names = [...covers.map(cover => cover.name), copyName, storyboardName];
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const bilibiliTitlePattern = /^Re0帝国篇解说 第\d{2}[A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*节｜\S+/gm;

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
  if (strictBilibili && text.match(bilibiliTitlePattern)?.length !== 1) {
    throw Error(`${copyName} 应有且仅有一条符合规格的 B站标题（Re0帝国篇解说 第{节号}节｜…）。`);
  }
}

export type ReleasePackageOptions = {
  strictBilibili?: boolean;
  expectedSha256?: string;
  expectedDir?: string;
};

// One MIME attachment, including CRLF after each 76-character Base64 line.
// The caller budgets headers, multipart boundaries and the actual message body separately.
export function encodedAttachmentBytes(bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) throw Error('附件字节数须为非负整数。');
  const chars = Math.ceil(bytes / 3) * 4;
  const encoded = chars + 2 * Math.ceil(chars / 76);
  if (!Number.isSafeInteger(encoded)) throw Error('附件编码体积超出可精确计算的范围。');
  return encoded;
}

export async function preflightReleaseDirectory(directory: string) {
  if (!directory.trim() || !(await stat(directory).catch(() => null))?.isDirectory()) {
    throw Error('--preflight-dir 需要指定可访问的定稿目录。');
  }
  const missing: string[] = [];
  const invalid: string[] = [];
  let total = 0;
  for (const name of names) {
    const info = await lstat(path.join(directory, name)).catch(() => null);
    if (!info) missing.push(name);
    else if (!info.isFile() || info.size === 0) invalid.push(name);
    else total += info.size;
  }
  if (missing.length || invalid.length) {
    const problems = [
      missing.length ? `缺少或无法访问 ${missing.join('、')}。` : '',
      invalid.length ? `请为 ${invalid.join('、')} 提供非空普通文件，不能使用符号链接。` : '',
    ];
    throw Error(`打包前清点未通过。${problems.join('')}`);
  }
  return {
    preflightComplete: true,
    entries: [...names],
    unpackedBytes: total,
    estimatedEncodedAttachmentBytes: encodedAttachmentBytes(total),
    scope: '按四个非空普通文件的总大小粗估单个附件的编码体积，未计 ZIP 压缩、正文和信头。仍需正式验包并核实外发授权。',
  };
}

export async function checkReleasePackage(file: string, options: ReleasePackageOptions = {}) {
  const { expectedSha256, expectedDir } = options;
  if (expectedSha256 !== undefined && !/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    throw Error('--expected-sha256 需要 64 位十六进制值。');
  }
  if (expectedDir !== undefined && (!expectedDir.trim() || !(await stat(expectedDir).catch(() => null))?.isDirectory())) {
    throw Error('--expected-dir 需要指定可访问的定稿目录。');
  }
  const archive = path.resolve(file);
  const buffer = await readFile(archive);
  const sha256 = hash('sha256', buffer);
  if (expectedSha256 !== undefined && sha256 !== expectedSha256.toLowerCase()) {
    throw Error('ZIP 的 SHA-256 与采用记录不一致，请核对待发附件。');
  }
  const entries = parseCentralDirectory(buffer);
  const entryNames = entries.map(entry => entry.name);
  const missing = names.filter(name => !entryNames.includes(name));
  if (entryNames.length !== names.length || missing.length) {
    const hint = missing.length ? `缺少 ${missing.join('、')}。` : '';
    const extra = entryNames.length > names.length - missing.length ? '请移除其他条目。' : '';
    throw Error(`ZIP 根目录必须各有一份 ${names.join('、')}。${hint}${extra}`);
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
  const files = names.map(name => {
    const data = byName.get(name)!;
    return { name, sha256: hash('sha256', data), bytes: data.length };
  });
  if (expectedDir !== undefined) {
    for (const item of files) {
      const source = path.join(expectedDir, item.name);
      const info = await lstat(source).catch(() => null);
      if (!info?.isFile()) throw Error(`请在定稿目录提供同名普通文件 ${item.name}。`);
      if (info.size !== item.bytes || hash('sha256', await readFile(source)) !== item.sha256) {
        throw Error(`包内 ${item.name} 与定稿目录中的文件不一致，请核对版本并重新打包。`);
      }
    }
  }
  const checks = [
    ...(expectedSha256 !== undefined ? ['ZIP 的 SHA-256 与采用记录一致'] : []),
    ...(expectedDir !== undefined ? ['包内四个文件的字节数和 SHA-256 与定稿目录一致'] : []),
    'ZIP 条目与 CRC',
    'PNG 文件头与尺寸',
    '非空 UTF-8 文案',
    ...(options.strictBilibili ? ['B站标题数量、前缀与节号格式检查'] : []),
    'PDF 文件头',
  ];
  return {
    passed: true,
    sha256,
    bytes: buffer.length,
    encodedAttachmentBytes: encodedAttachmentBytes(buffer.length),
    entries: [...names],
    files,
    checks,
    manualReview: ['B站标题、简介和 tags', '旁白、配乐与音效的必要署名与许可', '最终分镜稿完整度、批准版本与 SHA-256'],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = 'npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-release-package.ts';
  const usage = [
    '用法',
    `${command} --estimate-mail-bytes <预计附件字节数>`,
    `${command} --preflight-dir <定稿目录>`,
    `${command} [--strict-bilibili] [--expected-dir <定稿目录>] [--expected-sha256 <hex>] <发布包.zip>`,
    '打包前清点请单独使用 --preflight-dir。清点后仍需正式验包并核实外发授权。',
  ].join('\n');
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: 'boolean' },
        'estimate-mail-bytes': { type: 'string', multiple: true },
        'preflight-dir': { type: 'string', multiple: true },
        'strict-bilibili': { type: 'boolean' },
        'expected-sha256': { type: 'string', multiple: true },
        'expected-dir': { type: 'string', multiple: true },
      },
    });
    if (values.help) console.log(usage);
    else if (values['estimate-mail-bytes']) {
      const sizes = values['estimate-mail-bytes'];
      if (sizes.length !== 1 || !/^\d+$/.test(sizes[0]) || positionals.length || Object.keys(values).length !== 1) {
        throw Error('--estimate-mail-bytes 需单独使用，请提供一个非负整数字节数。');
      }
      const bytes = Number(sizes[0]);
      console.log(JSON.stringify({ bytes, encodedAttachmentBytes: encodedAttachmentBytes(bytes),
        scope: '仅估算单个附件的 Base64 和换行。正文、信头及 MIME 分隔符另计。' }, null, 2));
    } else if (values['preflight-dir']) {
      const dirs = values['preflight-dir'];
      if (dirs.length > 1) throw Error('--preflight-dir 只能指定一次。');
      if (positionals.length || values['strict-bilibili'] || values['expected-sha256'] || values['expected-dir']) {
        throw Error('--preflight-dir 需单独使用，不能与 ZIP 路径或验包选项同时指定。');
      }
      console.log(JSON.stringify(await preflightReleaseDirectory(dirs[0]!), null, 2));
    } else {
      if (positionals.length !== 1) throw Error(usage);
      const expected = values['expected-sha256'] ?? [];
      if (expected.length > 1) throw Error('--expected-sha256 只能指定一次。');
      const dirs = values['expected-dir'] ?? [];
      if (dirs.length > 1) throw Error('--expected-dir 只能指定一次。');
      const report = await checkReleasePackage(positionals[0]!, {
        strictBilibili: values['strict-bilibili'],
        expectedSha256: expected[0],
        expectedDir: dirs[0],
      });
      console.log(JSON.stringify(report, null, 2));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : '无法检查发布包。');
    process.exitCode = 1;
  }
}
