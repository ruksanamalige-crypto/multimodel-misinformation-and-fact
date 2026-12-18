import crypto from 'crypto';
import sharp from 'sharp';
import type { ExifExtractionResult } from './exifAnalysis.ts';

export interface ForensicAnalysisResult {
  sha256Hash: string;
  perceptualHash: string;
  forensicScore: number;
  notes: string[];
  metrics: {
    aspectRatio: string;
    megapixels: number;
    elaMeanDifference: number;
    channelStdDev: number[];
  };
}

/**
 * Computes a 64-bit Difference Hash (dHash) from a 9x8 grayscale image buffer.
 */
export async function computeDifferenceHash(buffer: Buffer): Promise<string> {
  const { data } = await sharp(buffer)
    .grayscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const left = data[row * 9 + col] ?? 0;
      const right = data[row * 9 + col + 1] ?? 0;
      bits += left > right ? '1' : '0';
    }
  }

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(hashA: string, hashB: string): number {
  if (hashA.length !== hashB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hashA.length; i++) {
    const xor = parseInt(hashA[i], 16) ^ parseInt(hashB[i], 16);
    dist += xor.toString(2).split('1').length - 1;
  }
  return dist;
}

export async function analyzeImageForensics(
  buffer: Buffer,
  exif: ExifExtractionResult,
): Promise<ForensicAnalysisResult> {
  const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const perceptualHash = await computeDifferenceHash(buffer);

  const notes: string[] = [];
  let score = 70; // Neutral baseline; adjusted by supporting consistency indicators

  const width = Math.max(exif.width, 1);
  const height = Math.max(exif.height, 1);
  const megapixels = Number(((width * height) / 1_000_000).toFixed(2));
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(width, height);
  const aspectRatio = `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;

  if (width < 400 || height < 400) {
    notes.push(
      `Low-resolution image (${width}x${height}px) may indicate heavy thumbnailing or repeated social re-sharing.`,
    );
    score -= 8;
  } else {
    notes.push(`Standard visual resolution (${width}x${height}px, ${megapixels} MP).`);
    score += 5;
  }

  // Error Level Analysis (ELA) residual proxy: recompress at Q90 and measure pixel delta
  const normalized = await sharp(buffer)
    .resize(256, 256, { fit: 'inside' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const recompressedJpg = await sharp(normalized.data, {
    raw: {
      width: normalized.info.width,
      height: normalized.info.height,
      channels: normalized.info.channels,
    },
  })
    .jpeg({ quality: 90 })
    .raw()
    .toBuffer();

  let diffSum = 0;
  const len = Math.min(normalized.data.length, recompressedJpg.length);
  for (let i = 0; i < len; i++) {
    diffSum += Math.abs((normalized.data[i] ?? 0) - (recompressedJpg[i] ?? 0));
  }
  const elaMeanDifference = len > 0 ? Number((diffSum / len).toFixed(2)) : 0;

  if (elaMeanDifference > 12) {
    notes.push(
      `Elevated recompression residual (${elaMeanDifference}) observed; could stem from high compression, sharpening, or localized edits.`,
    );
    score -= 10;
  } else {
    notes.push(
      `Uniform compression residual (${elaMeanDifference}) with no strong global re-encoding anomaly.`,
    );
    score += 5;
  }

  const stats = await sharp(buffer).stats();
  const channelStdDev = stats.channels.slice(0, 3).map((c) => Number(c.stdev.toFixed(2)));

  if (exif.hasExif) {
    if (exif.software && /photoshop|gimp|lightroom|snapseed|canva|midjourney|stable diffusion/i.test(exif.software)) {
      notes.push(
        `Software metadata ("${exif.software}") indicates post-processing or export software was used; this does not by itself prove misinformation.`,
      );
      score -= 10;
    } else if (exif.cameraMake || exif.cameraModel) {
      notes.push(`Hardware capture tag present (${exif.cameraMake ?? ''} ${exif.cameraModel ?? ''}).`.trim());
      score += 10;
    }
  } else {
    notes.push(
      'Forensic note: Absence of EXIF metadata is treated strictly as neutral, not evidence of tampering.',
    );
  }

  notes.push(
    'Important: Forensic indicators are supporting signals only and never constitute standalone proof of image manipulation.',
  );

  return {
    sha256Hash,
    perceptualHash,
    forensicScore: Math.max(15, Math.min(95, score)),
    notes,
    metrics: {
      aspectRatio,
      megapixels,
      elaMeanDifference,
      channelStdDev,
    },
  };
}
