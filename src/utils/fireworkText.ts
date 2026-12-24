export interface TextSparkPoint {
  x: number;
  y: number;
  lineIndex: number;
}

const BITMAP_FONT: Record<string, readonly string[]> = {
  M: ['10001', '11011', '10101', '10001', '10001'],
  E: ['11111', '10000', '11110', '10000', '11111'],
  R: ['11110', '10001', '11110', '10100', '10010'],
  Y: ['10001', '01010', '00100', '00100', '00100'],
  C: ['01111', '10000', '10000', '10000', '01111'],
  H: ['10001', '10001', '11111', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '11111'],
  S: ['01111', '10000', '01110', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100'],
  A: ['01110', '10001', '11111', '10001', '10001'],
  ' ': ['00000', '00000', '00000', '00000', '00000'],
};

function downsamplePoints(points: TextSparkPoint[], maxPoints: number): TextSparkPoint[] {
  if (points.length <= maxPoints) return points;
  const out: TextSparkPoint[] = [];
  const step = points.length / maxPoints;
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.floor(i * step)]);
  }
  return out;
}

function sampleBitmapFallback(
  lines: readonly string[],
  maxPoints: number,
): TextSparkPoint[] {
  const raw: TextSparkPoint[] = [];
  const maxCols = Math.max(
    1,
    ...lines.map((l) => l.length * 6 - 1),
  );
  const totalRows = lines.length * 7 - 2;

  lines.forEach((line, lineIndex) => {
    const upper = line.toUpperCase();
    const lineCols = upper.length * 6 - 1;
    const xStart = (maxCols - lineCols) * 0.5;
    const yBase = lineIndex * 7;

    for (let cIdx = 0; cIdx < upper.length; cIdx++) {
      const glyph = BITMAP_FONT[upper[cIdx]] ?? BITMAP_FONT[' '];
      for (let r = 0; r < glyph.length; r++) {
        const row = glyph[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] === '1') {
            const gx = xStart + cIdx * 6 + c;
            const gy = yBase + r;
            const nx = (gx / Math.max(1, maxCols - 1)) * 2 - 1;
            const ny = 0.5 - gy / Math.max(1, totalRows - 1);
            raw.push({ x: nx, y: ny * 0.85, lineIndex });
          }
        }
      }
    }
  });

  return downsamplePoints(raw, maxPoints);
}

/**
 * Samples crisp normalized 2D coordinates (`x in [-1, 1], y in [-0.45, 0.45]`, +y up)
 * representing multi-line greeting text for 3D firework bursts.
 * Uses offscreen Canvas in browsers and a deterministic 5x5 bitmap fallback in Node/jsdom.
 */
export function sampleTextSparkPoints(
  lines: readonly string[],
  maxPoints = 280,
): TextSparkPoint[] {
  if (lines.length === 0) return [];
  if (typeof document === 'undefined') {
    return sampleBitmapFallback(lines, maxPoints);
  }

  const canvas = document.createElement('canvas');
  const width = 520;
  const height = 200;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return sampleBitmapFallback(lines, maxPoints);
  }

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const rowHeight = height / Math.max(1, lines.length);
  lines.forEach((line, idx) => {
    const fontSize = line.length > 7 ? 64 : 74;
    ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(line.toUpperCase(), width * 0.5, rowHeight * (idx + 0.52));
  });

  const data = ctx.getImageData(0, 0, width, height).data;
  const raw: TextSparkPoint[] = [];
  const strideX = 6;
  const strideY = 6;

  for (let y = 0; y < height; y += strideY) {
    const lineIndex = Math.min(lines.length - 1, Math.floor(y / rowHeight));
    for (let x = 0; x < width; x += strideX) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 150) {
        const nx = (x / width) * 2 - 1;
        const ny = 0.5 - y / height;
        raw.push({ x: nx, y: ny * 0.92, lineIndex });
      }
    }
  }

  if (raw.length < 24) {
    return sampleBitmapFallback(lines, maxPoints);
  }

  return downsamplePoints(raw, maxPoints);
}
