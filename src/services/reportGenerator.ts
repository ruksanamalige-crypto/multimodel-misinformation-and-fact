import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';

export interface PdfReportData {
  id: number;
  createdAt: Date;
  imagePath: string;
  originalFilename: string;
  caption: string;
  verdict: string;
  confidenceScore: number;
  calibrationNote: string;
  summary: string;
  explanation: string;
  temporalAnalysis: string;
  geographicalAnalysis: string;
  contextualAnalysis: string;
  exif: {
    hasExif: boolean;
    width: number;
    height: number;
    format: string;
    cameraMake: string | null;
    cameraModel: string | null;
    capturedAt: string | null;
    gpsSummary: string | null;
    software: string | null;
  };
  visionSummary: string;
  ocrText: string;
  claims: Array<{ claimText: string; category: string; claimStatus: string }>;
  sources: Array<{
    title: string;
    url: string;
    sourceCategory: string;
    stance: string;
    credibilityScore: number;
  }>;
  limitations: string[];
}

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

function resolveSafeUploadPath(imagePath: string): string | null {
  const filename = path.basename(imagePath);
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  return resolved;
}

export async function generateVerificationPdfBuffer(data: PdfReportData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const verdictColors: Record<string, string> = {
      TRUE: '#16A34A',
      MISLEADING: '#D97706',
      FALSE: '#DC2626',
      INSUFFICIENT_EVIDENCE: '#64748B',
    };
    const badgeColor = verdictColors[data.verdict] ?? '#1E3A8A';

    // Header
    doc.rect(0, 0, doc.page.width, 84).fill('#0F172A');
    doc
      .fillColor('#FFFFFF')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text('VeritasLens — Multimodal Verification Report', 48, 26);
    doc
      .fillColor('#CBD5E1')
      .fontSize(10)
      .font('Helvetica')
      .text(
        `Report ID: #${data.id}  |  Analyzed: ${data.createdAt.toISOString().slice(0, 19).replace('T', ' ')} UTC`,
        48,
        52,
      );

    doc.moveDown(3);
    doc.y = 104;

    // Verdict Box
    doc
      .roundedRect(48, doc.y, doc.page.width - 96, 68, 6)
      .fillAndStroke('#F8FAFC', '#CBD5E1');
    const boxTop = doc.y;
    doc
      .fillColor(badgeColor)
      .fontSize(16)
      .font('Helvetica-Bold')
      .text(`VERDICT: ${data.verdict}`, 64, boxTop + 14);
    doc
      .fillColor('#0F172A')
      .fontSize(12)
      .font('Helvetica-Bold')
      .text(`Confidence Index: ${data.confidenceScore} / 100`, 360, boxTop + 16);
    doc
      .fillColor('#475569')
      .fontSize(9)
      .font('Helvetica')
      .text(data.calibrationNote, 64, boxTop + 40, { width: doc.page.width - 128 });

    doc.y = boxTop + 84;

    // Caption & Summary
    const addSection = (title: string, body: string) => {
      if (doc.y > doc.page.height - 120) doc.addPage();
      doc.fillColor('#1E3A8A').fontSize(12).font('Helvetica-Bold').text(title);
      doc.moveDown(0.25);
      doc.fillColor('#1E293B').fontSize(10).font('Helvetica').text(body || 'Not available');
      doc.moveDown(0.8);
    };

    addSection('Submitted Caption', data.caption || '(No caption submitted)');
    addSection('Executive Summary', data.summary);
    addSection('Detailed Explanation', data.explanation);

    // Embedded Uploaded Image (confined safely inside uploads/)
    const safeImg = resolveSafeUploadPath(data.imagePath);
    if (safeImg && (data.exif.format === 'jpeg' || data.exif.format === 'png' || data.exif.format === 'jpg')) {
      if (doc.y > doc.page.height - 230) doc.addPage();
      doc.fillColor('#1E3A8A').fontSize(12).font('Helvetica-Bold').text('Analyzed Media Preview');
      doc.moveDown(0.3);
      try {
        doc.image(safeImg, { fit: [260, 170] });
        doc.moveDown(0.8);
      } catch {
        doc.fillColor('#64748B').fontSize(9).text(`[Image file: ${data.originalFilename}]`);
        doc.moveDown(0.5);
      }
    }

    // Image & EXIF Findings
    addSection(
      'Image Metadata & EXIF Forensics',
      [
        `Dimensions: ${data.exif.width} x ${data.exif.height} (${data.exif.format.toUpperCase()})`,
        `EXIF Embedded: ${data.exif.hasExif ? 'Yes' : 'No (Note: missing EXIF never proves tampering)'}`,
        `Camera: ${[data.exif.cameraMake, data.exif.cameraModel].filter(Boolean).join(' ') || 'Unavailable'}`,
        `Captured Date: ${data.exif.capturedAt || 'Unavailable'}`,
        `GPS: ${data.exif.gpsSummary || 'Unavailable'}`,
        `Software Tag: ${data.exif.software || 'None'}`,
      ].join('\n'),
    );

    addSection('Computer Vision Description', data.visionSummary);
    addSection('Extracted Visible Text (OCR)', data.ocrText || 'No visible text detected.');
    addSection(
      'Multimodal Consistency Checks',
      `Temporal: ${data.temporalAnalysis}\nGeographical: ${data.geographicalAnalysis}\nContextual: ${data.contextualAnalysis}`,
    );

    if (data.claims.length > 0) {
      addSection(
        'Extracted Factual Claims',
        data.claims
          .map((c, i) => `${i + 1}. [${c.category} | ${c.claimStatus.toUpperCase()}] ${c.claimText}`)
          .join('\n'),
      );
    }

    if (data.sources.length > 0) {
      const supporting = data.sources.filter((s) => s.stance === 'supporting');
      const contradicting = data.sources.filter((s) => s.stance === 'contradicting');
      const neutral = data.sources.filter((s) => s.stance === 'neutral');

      if (supporting.length > 0) {
        addSection(
          'Supporting Evidence Sources',
          supporting
            .map(
              (s) =>
                `• ${s.title} (${s.sourceCategory}, Credibility ${s.credibilityScore}/100)\n  ${s.url}`,
            )
            .join('\n'),
        );
      }
      if (contradicting.length > 0) {
        addSection(
          'Contradicting Evidence Sources',
          contradicting
            .map(
              (s) =>
                `• ${s.title} (${s.sourceCategory}, Credibility ${s.credibilityScore}/100)\n  ${s.url}`,
            )
            .join('\n'),
        );
      }
      if (neutral.length > 0) {
        addSection(
          'Additional Referenced Sources',
          neutral
            .map(
              (s) =>
                `• ${s.title} (${s.sourceCategory}, Credibility ${s.credibilityScore}/100)\n  ${s.url}`,
            )
            .join('\n'),
        );
      }
    }

    if (data.limitations.length > 0) {
      addSection('Limitations & Uncertainties', data.limitations.map((l) => `• ${l}`).join('\n'));
    }

    doc.end();
  });
}
