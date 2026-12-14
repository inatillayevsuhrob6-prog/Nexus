import zlib from 'node:zlib';

export interface ChartPoint {
  date: string; // YYYY-MM-DD
  subscribers: number;
  postsPublished: number;
}

export interface ChannelChartInput {
  channelTitle: string;
  username?: string | null;
  reportDate: string;
  currentSubscribers: number;
  dailyDelta: number;
  totalBotPosts: number;
  history: ChartPoint[];
}

// Crisp 5x7 pixel bitmap font for ASCII characters (A-Z, 0-9, punctuation)
const FONT_5X7: Record<string, string[]> = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '|': ['00100', '00100', '00100', '00100', '00100', '00100', '00100'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '@': ['01110', '10001', '10111', '10101', '10111', '10000', '01110'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
};

function normalizeLabel(input: string): string {
  return input
    .replace(/[‘’`ʻʼ]/g, "'")
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 +\-.,:/|_@()'%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

class CanvasRaster {
  readonly width: number;
  readonly height: number;
  private readonly pixels: Uint8Array;

  constructor(width: number, height: number, bgHex: string) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height * 4);
    const [r, g, b] = this.parseHex(bgHex);
    for (let i = 0; i < this.pixels.length; i += 4) {
      this.pixels[i] = r;
      this.pixels[i + 1] = g;
      this.pixels[i + 2] = b;
      this.pixels[i + 3] = 255;
    }
  }

  private parseHex(hex: string): [number, number, number] {
    const clean = hex.replace('#', '');
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  blendPixel(x: number, y: number, r: number, g: number, b: number, alpha = 1): void {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || xi >= this.width || yi < 0 || yi >= this.height) return;
    const idx = (yi * this.width + xi) * 4;
    if (alpha >= 0.999) {
      this.pixels[idx] = r;
      this.pixels[idx + 1] = g;
      this.pixels[idx + 2] = b;
      this.pixels[idx + 3] = 255;
      return;
    }
    const inv = 1 - alpha;
    this.pixels[idx] = Math.round(this.pixels[idx] * inv + r * alpha);
    this.pixels[idx + 1] = Math.round(this.pixels[idx + 1] * inv + g * alpha);
    this.pixels[idx + 2] = Math.round(this.pixels[idx + 2] * inv + b * alpha);
  }

  fillRect(x: number, y: number, w: number, h: number, hex: string, alpha = 1): void {
    const [r, g, b] = this.parseHex(hex);
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.ceil(x + w));
    const y1 = Math.min(this.height, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.blendPixel(px, py, r, g, b, alpha);
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, hex: string, thickness = 1): void {
    this.fillRect(x, y, w, thickness, hex);
    this.fillRect(x, y + h - thickness, w, thickness, hex);
    this.fillRect(x, y, thickness, h, hex);
    this.fillRect(x + w - thickness, y, thickness, h, hex);
  }

  drawCircle(cx: number, cy: number, radius: number, hex: string, alpha = 1): void {
    const [r, g, b] = this.parseHex(hex);
    const rSq = radius * radius;
    for (let dy = -Math.ceil(radius); dy <= Math.ceil(radius); dy++) {
      for (let dx = -Math.ceil(radius); dx <= Math.ceil(radius); dx++) {
        if (dx * dx + dy * dy <= rSq) {
          this.blendPixel(cx + dx, cy + dy, r, g, b, alpha);
        }
      }
    }
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, hex: string, thickness = 2): void {
    const [r, g, b] = this.parseHex(hex);
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const rad = thickness / 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      for (let dy = -Math.ceil(rad); dy <= Math.ceil(rad); dy++) {
        for (let dx = -Math.ceil(rad); dx <= Math.ceil(rad); dx++) {
          if (dx * dx + dy * dy <= rad * rad + 0.3) {
            this.blendPixel(px + dx, py + dy, r, g, b, 1);
          }
        }
      }
    }
  }

  drawText(
    rawText: string,
    x: number,
    y: number,
    hex: string,
    scale = 2,
    align: 'left' | 'center' | 'right' = 'left'
  ): void {
    const text = normalizeLabel(rawText);
    if (!text) return;
    const [r, g, b] = this.parseHex(hex);
    const charStep = 6 * scale;
    const totalW = text.length * charStep - scale;
    let startX = x;
    if (align === 'center') startX = x - Math.round(totalW / 2);
    if (align === 'right') startX = x - totalW;

    for (let cIdx = 0; cIdx < text.length; cIdx++) {
      const glyph = FONT_5X7[text[cIdx]] ?? FONT_5X7[' '];
      const gx = startX + cIdx * charStep;
      for (let row = 0; row < 7; row++) {
        const line = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (line[col] === '1') {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                this.blendPixel(gx + col * scale + sx, y + row * scale + sy, r, g, b, 1);
              }
            }
          }
        }
      }
    }
  }

  toPngBuffer(): Buffer {
    const stride = this.width * 4 + 1;
    const raw = Buffer.alloc(stride * this.height);
    for (let y = 0; y < this.height; y++) {
      const rowOffset = y * stride;
      raw[rowOffset] = 0; // filter: None
      const srcOffset = y * this.width * 4;
      raw.set(this.pixels.subarray(srcOffset, srcOffset + this.width * 4), rowOffset + 1);
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.width, 0);
    ihdr.writeUInt32BE(this.height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const compressed = zlib.deflateSync(raw, { level: 6 });
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
  }
}

export function createChannelStatsChartPng(input: ChannelChartInput): Buffer {
  const width = 900;
  const height = 500;
  const c = new CanvasRaster(width, height, '#0F172A');

  // Outer panel border
  c.strokeRect(16, 16, width - 32, height - 32, '#1E293B', 2);

  // Header
  c.drawText('NEXUS AI MANAGER | KANAL STATISTIKASI', 40, 34, '#38BDF8', 2, 'left');
  c.drawText(`${input.reportDate} 07:00 TASHKENT`, width - 40, 34, '#94A3B8', 2, 'right');

  const channelLabel = input.username
    ? `${input.channelTitle} (@${input.username})`
    : input.channelTitle;
  c.drawText(channelLabel.slice(0, 44), 40, 62, '#F8FAFC', 2, 'left');

  // 3 KPI Cards
  const cardY = 98;
  const cardH = 74;
  const cardW = 258;
  const cardXs = [40, 321, 602];

  const deltaPrefix = input.dailyDelta > 0 ? '+' : '';
  const deltaColor =
    input.dailyDelta > 0 ? '#34D399' : input.dailyDelta < 0 ? '#FB7185' : '#CBD5E1';

  const kpis = [
    { label: 'OBUNACHILAR', val: input.currentSubscribers.toLocaleString('en-US'), color: '#38BDF8' },
    { label: "KUNLIK O'ZGARISH", val: `${deltaPrefix}${input.dailyDelta}`, color: deltaColor },
    { label: 'BOT POSTLARI', val: String(input.totalBotPosts), color: '#A78BFA' },
  ];

  kpis.forEach((kpi, i) => {
    const kx = cardXs[i];
    c.fillRect(kx, cardY, cardW, cardH, '#1E293B', 0.9);
    c.strokeRect(kx, cardY, cardW, cardH, '#334155', 1);
    c.drawText(kpi.label, kx + 16, cardY + 12, '#94A3B8', 2, 'left');
    c.drawText(kpi.val, kx + 16, cardY + 38, kpi.color, 3, 'left');
  });

  // Chart Box
  const plotLeft = 104;
  const plotRight = 848;
  const plotTop = 210;
  const plotBottom = 408;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  c.fillRect(40, 188, width - 80, 258, '#0B1220', 0.95);
  c.strokeRect(40, 188, width - 80, 258, '#1E293B', 1);

  const series =
    input.history.length > 0
      ? input.history.slice(-7)
      : [{ date: input.reportDate, subscribers: input.currentSubscribers, postsPublished: input.totalBotPosts }];

  const values = series.map((p) => p.subscribers);
  let minVal = Math.min(...values);
  let maxVal = Math.max(...values);
  if (minVal === maxVal) {
    minVal = Math.max(0, minVal - 2);
    maxVal = maxVal + 2;
  } else {
    const pad = Math.max(1, Math.ceil((maxVal - minVal) * 0.2));
    minVal = Math.max(0, minVal - pad);
    maxVal = maxVal + pad;
  }

  // Horizontal grid lines + Y axis values
  for (let g = 0; g <= 4; g++) {
    const ratio = g / 4;
    const gy = Math.round(plotBottom - ratio * plotH);
    c.fillRect(plotLeft, gy, plotW, 1, '#1E293B');
    const tickVal = Math.round(minVal + ratio * (maxVal - minVal));
    c.drawText(String(tickVal), plotLeft - 10, gy - 7, '#64748B', 2, 'right');
  }

  // Compute point coordinates
  const coords = series.map((pt, idx) => {
    const px =
      series.length === 1
        ? Math.round(plotLeft + plotW / 2)
        : Math.round(plotLeft + (idx / (series.length - 1)) * plotW);
    const norm = (pt.subscribers - minVal) / Math.max(1, maxVal - minVal);
    const py = Math.round(plotBottom - norm * plotH);
    return { x: px, y: py, pt };
  });

  // Subtle shaded bars / area beneath points
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const steps = Math.max(1, b.x - a.x);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const sx = a.x + s;
      const sy = a.y + (b.y - a.y) * t;
      c.fillRect(sx, sy, 1, plotBottom - sy, '#0EA5E9', 0.14);
    }
  }
  if (coords.length === 1) {
    const only = coords[0];
    c.fillRect(only.x - 40, only.y, 80, plotBottom - only.y, '#0EA5E9', 0.18);
  }

  // Line segments
  for (let i = 0; i < coords.length - 1; i++) {
    c.drawLine(coords[i].x, coords[i].y, coords[i + 1].x, coords[i + 1].y, '#38BDF8', 3);
  }

  // Data point circles and labels
  for (const node of coords) {
    c.drawCircle(node.x, node.y, 7, '#0F172A');
    c.drawCircle(node.x, node.y, 5, '#38BDF8');
    c.drawCircle(node.x, node.y, 2, '#F8FAFC');

    c.drawText(String(node.pt.subscribers), node.x, Math.max(plotTop - 16, node.y - 22), '#E2E8F0', 2, 'center');
    const shortDate = node.pt.date.slice(5); // MM-DD
    c.drawText(shortDate, node.x, plotBottom + 12, '#94A3B8', 2, 'center');
  }

  // Footer
  c.drawText(
    'TELEGRAM BOT API: ANIQ OBUNACHILAR VA BOT POSTLARI | VIEWS/FORWARDS BERILMAYDI',
    width / 2,
    height - 34,
    '#64748B',
    1,
    'center'
  );

  return c.toPngBuffer();
}
