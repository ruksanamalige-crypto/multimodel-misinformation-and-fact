import exifr from 'exifr';
import sharp from 'sharp';

export interface ExifExtractionResult {
  width: number;
  height: number;
  format: string;
  hasExif: boolean;
  cameraMake: string | null;
  cameraModel: string | null;
  software: string | null;
  capturedAt: string | null;
  orientation: string | null;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  gpsSummary: string | null;
  rawExif: Record<string, unknown>;
  notes: string[];
}

function sanitizeExifValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.slice(0, 12).map(sanitizeExifValue);
  }
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    return `[Binary ${val.length} bytes]`;
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val).slice(0, 20)) {
      out[k] = sanitizeExifValue(v);
    }
    return out;
  }
  return String(val);
}

export async function extractImageExif(buffer: Buffer): Promise<ExifExtractionResult> {
  const notes: string[] = [];
  const meta = await sharp(buffer).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  const format = meta.format ?? 'unknown';

  let parsed: Record<string, unknown> = {};
  let gps: { latitude?: number; longitude?: number } | null = null;

  try {
    const raw = await exifr.parse(buffer, {
      tiff: true,
      exif: true,
      gps: true,
      xmp: true,
      iptc: true,
      jfif: true,
    });
    if (raw && typeof raw === 'object') {
      parsed = raw as Record<string, unknown>;
    }
  } catch {
    notes.push('Standard EXIF segment not found or could not be decoded.');
  }

  try {
    const gpsData = await exifr.gps(buffer);
    if (
      gpsData &&
      typeof gpsData.latitude === 'number' &&
      typeof gpsData.longitude === 'number' &&
      Number.isFinite(gpsData.latitude) &&
      Number.isFinite(gpsData.longitude)
    ) {
      gps = {
        latitude: Number(gpsData.latitude.toFixed(6)),
        longitude: Number(gpsData.longitude.toFixed(6)),
      };
    }
  } catch {
    // No GPS block present
  }

  const cameraMake = typeof parsed['Make'] === 'string' ? parsed['Make'].trim() : null;
  const cameraModel = typeof parsed['Model'] === 'string' ? parsed['Model'].trim() : null;
  const software = typeof parsed['Software'] === 'string' ? parsed['Software'].trim() : null;

  let capturedAt: string | null = null;
  const dateCandidate =
    parsed['DateTimeOriginal'] ?? parsed['CreateDate'] ?? parsed['ModifyDate'] ?? null;
  if (dateCandidate instanceof Date && !Number.isNaN(dateCandidate.getTime())) {
    capturedAt = dateCandidate.toISOString();
  } else if (typeof dateCandidate === 'string' && dateCandidate.trim()) {
    capturedAt = dateCandidate.trim();
  }

  const orientation =
    parsed['Orientation'] !== undefined && parsed['Orientation'] !== null
      ? String(parsed['Orientation'])
      : meta.orientation !== undefined
        ? String(meta.orientation)
        : null;

  const EXIF_SPECIFIC_KEYS = [
    'ExposureTime',
    'FNumber',
    'ISO',
    'FocalLength',
    'LensModel',
    'LensMake',
    'Flash',
    'WhiteBalance',
    'Artist',
    'Copyright',
    'DateTime',
    'ExifVersion',
    'MeteringMode',
  ];

  const hasExif = Boolean(
    cameraMake ||
      cameraModel ||
      software ||
      capturedAt ||
      gps ||
      EXIF_SPECIFIC_KEYS.some((k) => parsed[k] !== undefined && parsed[k] !== null),
  );

  if (!hasExif) {
    notes.push(
      'No embedded EXIF camera metadata detected. Note: Social platforms and messaging apps routinely strip EXIF metadata on upload, so missing EXIF alone never proves an image is fake.',
    );
  } else {
    notes.push('Embedded metadata extracted successfully from image header.');
    if (software) {
      notes.push(`Editing/export software tag detected: ${software}.`);
    }
  }

  const gpsSummary = gps
    ? `Lat ${gps.latitude}, Lon ${gps.longitude}`
    : 'No embedded GPS coordinates found';

  const safeRaw: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed).slice(0, 40)) {
    if (key === 'MakerNote' || key === 'UserComment') continue;
    safeRaw[key] = sanitizeExifValue(value);
  }

  return {
    width,
    height,
    format,
    hasExif,
    cameraMake,
    cameraModel,
    software,
    capturedAt,
    orientation,
    gpsLatitude: gps?.latitude ?? null,
    gpsLongitude: gps?.longitude ?? null,
    gpsSummary,
    rawExif: safeRaw,
    notes,
  };
}
