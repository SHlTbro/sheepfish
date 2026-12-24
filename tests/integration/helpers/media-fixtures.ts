import sharp from "sharp";

function mp4Box(type: string, ...payloads: Buffer[]): Buffer {
  const body = Buffer.concat(payloads);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + body.length, 0);
  header.write(type, 4, 4, "ascii");
  return Buffer.concat([header, body]);
}

function mp4FullBox(
  type: string,
  version: number,
  flags: number,
  ...payloads: Buffer[]
): Buffer {
  const vf = Buffer.alloc(4);
  vf[0] = version;
  vf[1] = (flags >> 16) & 0xff;
  vf[2] = (flags >> 8) & 0xff;
  vf[3] = flags & 0xff;
  return mp4Box(type, vf, ...payloads);
}

function u32be(value: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32BE(value >>> 0, 0);
  return buf;
}

function u16be(value: number): Buffer {
  const buf = Buffer.alloc(2);
  buf.writeUInt16BE(value & 0xffff, 0);
  return buf;
}

export function makeTestMp4(): Buffer {
  const sps = Buffer.from([0x67, 0x42, 0xc0, 0x0a, 0xd9, 0x0f, 0x84, 0x89]);
  const pps = Buffer.from([0x68, 0xce, 0x38, 0x80]);
  const idr = Buffer.from([
    0x65, 0x88, 0x84, 0x00, 0x10, 0xff, 0xfe, 0xf6, 0xf0, 0xfe, 0x05, 0x36,
    0x56, 0x04, 0x50, 0x96, 0x7b, 0xdf, 0xff,
  ]);
  const sample = Buffer.concat([u32be(idr.length), idr]);

  const avcC = mp4Box(
    "avcC",
    Buffer.from([
      1,
      sps[1] ?? 0x42,
      sps[2] ?? 0xc0,
      sps[3] ?? 0x0a,
      0xff,
      0xe1,
      (sps.length >> 8) & 0xff,
      sps.length & 0xff,
      ...sps,
      1,
      (pps.length >> 8) & 0xff,
      pps.length & 0xff,
      ...pps,
    ])
  );

  const avc1Body = Buffer.alloc(78);
  avc1Body.writeUInt16BE(1, 6);
  avc1Body.writeUInt16BE(16, 24);
  avc1Body.writeUInt16BE(16, 26);
  avc1Body.writeUInt32BE(0x00480000, 28);
  avc1Body.writeUInt32BE(0x00480000, 32);
  avc1Body.writeUInt16BE(1, 40);
  avc1Body.writeUInt16BE(24, 74);
  avc1Body.writeInt16BE(-1, 76);

  const avc1 = mp4Box("avc1", avc1Body, avcC);
  const stsd = mp4FullBox("stsd", 0, 0, u32be(1), avc1);
  const stts = mp4FullBox("stts", 0, 0, u32be(1), u32be(1), u32be(1000));
  const stsc = mp4FullBox("stsc", 0, 0, u32be(1), u32be(1), u32be(1), u32be(1));
  const stsz = mp4FullBox("stsz", 0, 0, u32be(0), u32be(1), u32be(sample.length));
  const stss = mp4FullBox("stss", 0, 0, u32be(1), u32be(1));

  const ftyp = mp4Box(
    "ftyp",
    Buffer.from("isom", "ascii"),
    u32be(0x200),
    Buffer.from("isomiso2avc1mp41", "ascii")
  );

  const buildMoov = (mdatOffset: number): Buffer => {
    const stco = mp4FullBox("stco", 0, 0, u32be(1), u32be(mdatOffset));
    const stbl = mp4Box("stbl", stsd, stts, stss, stsc, stsz, stco);
    const urlBox = mp4FullBox("url ", 0, 1);
    const dref = mp4FullBox("dref", 0, 0, u32be(1), urlBox);
    const dinf = mp4Box("dinf", dref);
    const vmhd = mp4FullBox("vmhd", 0, 1, Buffer.alloc(8));
    const minf = mp4Box("minf", vmhd, dinf, stbl);
    const hdlr = mp4FullBox(
      "hdlr",
      0,
      0,
      u32be(0),
      Buffer.from("vide", "ascii"),
      Buffer.alloc(12),
      Buffer.from("VideoHandler\0", "ascii")
    );
    const mdhd = mp4FullBox(
      "mdhd",
      0,
      0,
      u32be(0),
      u32be(0),
      u32be(1000),
      u32be(1000),
      u16be(0x55c4),
      u16be(0)
    );
    const mdia = mp4Box("mdia", mdhd, hdlr, minf);
    const tkhdPayload = Buffer.alloc(80);
    tkhdPayload.writeUInt32BE(1, 8);
    tkhdPayload.writeUInt32BE(1000, 16);
    tkhdPayload.writeUInt32BE(0x00010000, 36);
    tkhdPayload.writeUInt32BE(0x00010000, 52);
    tkhdPayload.writeUInt32BE(0x40000000, 68);
    tkhdPayload.writeUInt32BE(16 << 16, 72);
    tkhdPayload.writeUInt32BE(16 << 16, 76);
    const tkhd = mp4FullBox("tkhd", 0, 3, tkhdPayload);
    const trak = mp4Box("trak", tkhd, mdia);
    const mvhdPayload = Buffer.alloc(96);
    mvhdPayload.writeUInt32BE(1000, 8);
    mvhdPayload.writeUInt32BE(1000, 12);
    mvhdPayload.writeUInt32BE(0x00010000, 16);
    mvhdPayload.writeUInt16BE(0x0100, 20);
    mvhdPayload.writeUInt32BE(0x00010000, 32);
    mvhdPayload.writeUInt32BE(0x00010000, 48);
    mvhdPayload.writeUInt32BE(0x40000000, 64);
    mvhdPayload.writeUInt32BE(2, 92);
    const mvhd = mp4FullBox("mvhd", 0, 0, mvhdPayload);
    return mp4Box("moov", mvhd, trak);
  };

  const moovSize = buildMoov(0).length;
  const mdatDataOffset = ftyp.length + moovSize + 8;
  return Buffer.concat([ftyp, buildMoov(mdatDataOffset), mp4Box("mdat", sample)]);
}

export function makeFakeQuickTimeMov(): Buffer {
  return mp4Box(
    "ftyp",
    Buffer.from("qt  ", "ascii"),
    u32be(0x20050300),
    Buffer.from("qt  ", "ascii")
  );
}

const TWO_FRAME_ANIMATED_GIF_HEX =
  "47494638396102000200f00000ff00000000ff21ff0b4e45545343415045322e300301000000" +
  "21f904040a0000002c0000000002000200000202440100" +
  "21f904040a0000002c00000000020002000002024c01003b";

export async function makeTestGif(width = 48, height = 48): Promise<Buffer> {
  const base = Buffer.from(TWO_FRAME_ANIMATED_GIF_HEX, "hex");
  if (width === 2 && height === 2) {
    return base;
  }
  return sharp(base, { animated: true, failOn: "error" })
    .resize({ width, height, kernel: "nearest" })
    .gif({ delay: [100, 100], loop: 0 })
    .toBuffer();
}

export async function makeTestWebp(width = 48, height = 48): Promise<Buffer> {
  const base = Buffer.from(TWO_FRAME_ANIMATED_GIF_HEX, "hex");
  return sharp(base, { animated: true, failOn: "error" })
    .resize({ width, height, kernel: "nearest" })
    .webp({ quality: 85, delay: [100, 100], loop: 0 })
    .toBuffer();
}

export async function makeStaticGif(width = 48, height = 48): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 230, g: 120, b: 170, alpha: 1 } },
  })
    .gif()
    .toBuffer();
}

export async function makeStaticWebp(width = 48, height = 48): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 100, g: 180, b: 230, alpha: 1 } },
  })
    .webp({ quality: 85 })
    .toBuffer();
}
