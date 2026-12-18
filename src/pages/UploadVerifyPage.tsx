import { useRef, useState, type DragEvent } from 'react';
import {
  CheckCircle2,
  FileText,
  Loader2,
  ScanEye,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PageRoute } from '../types/verification.ts';

interface UploadVerifyPageProps {
  onNavigate: (page: PageRoute, verificationId?: number) => void;
}

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

interface PreInspectionOutput {
  verificationId?: number;
  exif?: {
    width: number;
    height: number;
    format: string;
    hasExif: boolean;
    cameraMake: string | null;
    cameraModel: string | null;
    software: string | null;
    capturedAt: string | null;
    gpsSummary: string | null;
    notes: string[];
  };
  forensics?: {
    sha256Hash: string;
    perceptualHash: string;
    forensicScore: number;
    notes: string[];
  };
  duplicateMatches?: number;
  vision?: {
    description: string;
    objects: string[];
    landmarks: string[];
    ocrText: string;
    ocrConfidence: number;
  };
}

export function UploadVerifyPage({ onNavigate }: UploadVerifyPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [sourceType, setSourceType] = useState<'caption' | 'social_post' | 'headline' | 'statement'>('caption');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [activeStep, setActiveStep] = useState<number>(0);
  const [busyMode, setBusyMode] = useState<'none' | 'upload' | 'vision' | 'verify'>('none');
  const [error, setError] = useState<string | null>(null);
  const [preInspection, setPreInspection] = useState<PreInspectionOutput | null>(null);

  const handleFileSelected = (file: File | undefined) => {
    setError(null);
    setPreInspection(null);
    if (!file) return;

    if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
      setError('Unsupported file format. Please upload a JPEG, JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('File size exceeds the 10 MB limit.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setUploadProgress(100);
  };

  const clearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setUploadProgress(0);
    setPreInspection(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileSelected(e.dataTransfer.files?.[0]);
  };

  const runUploadOnly = async () => {
    if (!selectedFile) {
      setError('Please choose an image file first.');
      return;
    }
    setBusyMode('upload');
    setError(null);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      formData.append('caption', caption.trim());
      const res = await authFetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setPreInspection({
        verificationId: data.verificationId,
        exif: data.exif,
        forensics: data.forensics,
        duplicateMatches: data.duplicateMatches,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setBusyMode('none');
    }
  };

  const runVisionAndOcr = async () => {
    if (!selectedFile && !preInspection?.verificationId) {
      setError('Please select an image first.');
      return;
    }
    setBusyMode('vision');
    setError(null);
    try {
      let res: Response;
      if (preInspection?.verificationId) {
        res = await authFetch('/api/analyze-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verificationId: preInspection.verificationId }),
        });
      } else {
        const formData = new FormData();
        formData.append('image', selectedFile!);
        res = await authFetch('/api/analyze-image', { method: 'POST', body: formData });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Image analysis failed.');
      setPreInspection((prev) => ({
        ...prev,
        exif: data.exif,
        forensics: data.forensics,
        duplicateMatches: data.duplicateMatches,
        vision: data.vision,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image vision analysis failed.');
    } finally {
      setBusyMode('none');
    }
  };

  const runFullVerification = async () => {
    if (!selectedFile && !preInspection?.verificationId) {
      setError('Please upload an image before starting verification.');
      return;
    }
    if (!caption.trim()) {
      setError('Please enter a caption, headline, or claim associated with this image.');
      return;
    }
    setBusyMode('verify');
    setError(null);
    setActiveStep(1);

    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev < 4 ? prev + 1 : prev));
    }, 2200);

    try {
      let res: Response;
      if (preInspection?.verificationId) {
        res = await authFetch('/api/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            verificationId: preInspection.verificationId,
            caption: caption.trim(),
            sourceType,
          }),
        });
      } else {
        const formData = new FormData();
        formData.append('image', selectedFile!);
        formData.append('caption', caption.trim());
        formData.append('sourceType', sourceType);
        res = await authFetch('/api/verify', { method: 'POST', body: formData });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed.');

      setActiveStep(5);
      onNavigate('results', data.verificationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Multimodal verification failed.');
      setActiveStep(0);
    } finally {
      window.clearInterval(timer);
      setBusyMode('none');
    }
  };

  const pipelineSteps = [
    'Validating file & extracting EXIF metadata',
    'Running pixel forensics & perceptual hashing',
    'Analyzing visual scene & extracting OCR text',
    'Extracting NLP claims & retrieving web evidence',
    'Generating explainable verdict & saving to Cloud SQL',
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Multimodal Image & Caption Verification</h1>
        <p className="text-sm text-slate-600 mt-1">
          Upload an image (JPEG, PNG, or WebP up to 10 MB) and enter its caption or headline to run
          forensic, visual, and web-grounded fact verification.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Image Upload */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">1. Upload Media</h2>
            {selectedFile && (
              <button
                type="button"
                onClick={clearFile}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                <X className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>

          {!previewUrl ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-300 hover:border-blue-500 bg-slate-50/60'
              }`}
            >
              <UploadCloud className="w-10 h-10 text-blue-700 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-800">
                Drag and drop an image here, or click to browse
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Supports JPEG, JPG, PNG, WebP · Maximum file size 10 MB
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center max-h-80">
                <img
                  src={previewUrl}
                  alt="Selected upload preview"
                  className="max-h-80 w-auto object-contain"
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="truncate font-medium">{selectedFile?.name}</span>
                <span className="font-mono tabular-nums shrink-0">
                  {selectedFile ? `${(selectedFile.size / 1024).toFixed(1)} KB` : ''} · Ready (
                  {uploadProgress}%)
                </span>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={!selectedFile || busyMode !== 'none'}
              onClick={runUploadOnly}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {busyMode === 'upload' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>Inspect EXIF & Hash</span>
            </button>
            <button
              type="button"
              disabled={!selectedFile || busyMode !== 'none'}
              onClick={runVisionAndOcr}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {busyMode === 'vision' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ScanEye className="w-3.5 h-3.5" />
              )}
              <span>Run Vision & OCR</span>
            </button>
          </div>
        </div>

        {/* Right: Caption & Verification Launch */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">2. Associated Caption or Claim</h2>

          <div className="space-y-2">
            <label htmlFor="source-type" className="block text-xs font-medium text-slate-700">
              Text Format
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['caption', 'Image Caption'],
                  ['social_post', 'Social Post'],
                  ['headline', 'News Headline'],
                  ['statement', 'Fact Claim'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSourceType(value)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sourceType === value
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="caption-input" className="block text-xs font-medium text-slate-700">
              Caption / Claim Text
            </label>
            <textarea
              id="caption-input"
              rows={5}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Paste the caption, social media description, or news headline accompanying this image..."
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="flex justify-between text-xs text-slate-500 tabular-nums">
              <span>Include dates, locations, or names if present in the original post.</span>
              <span>{caption.length} / 4000</span>
            </div>
          </div>

          <button
            type="button"
            disabled={busyMode !== 'none'}
            onClick={runFullVerification}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {busyMode === 'verify' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Running Multimodal Verification...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Image & Caption</span>
              </>
            )}
          </button>

          {activeStep > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Verification Progress</div>
              <div className="space-y-1.5">
                {pipelineSteps.map((label, idx) => {
                  const stepNum = idx + 1;
                  const done = activeStep > stepNum;
                  const current = activeStep === stepNum;
                  return (
                    <div key={label} className="flex items-center gap-2 text-xs">
                      {done ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : current ? (
                        <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0" />
                      )}
                      <span className={current ? 'font-medium text-slate-900' : 'text-slate-600'}>
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Optional Pre-Inspection Results */}
      {preInspection && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Pre-Verification Image & EXIF Inspection
            </h2>
            {preInspection.verificationId && (
              <span className="text-xs font-mono text-slate-500">
                Saved Record #{preInspection.verificationId}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            {preInspection.exif && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700">EXIF & Forensics</h3>
                <div className="space-y-1 text-xs text-slate-600">
                  <div>
                    Dimensions:{' '}
                    <span className="font-mono text-slate-900">
                      {preInspection.exif.width} × {preInspection.exif.height} (
                      {preInspection.exif.format.toUpperCase()})
                    </span>
                  </div>
                  <div>
                    EXIF Embedded:{' '}
                    <span className="font-medium text-slate-900">
                      {preInspection.exif.hasExif ? 'Yes' : 'No (Neutral — not proof of fake)'}
                    </span>
                  </div>
                  <div>
                    Camera:{' '}
                    <span className="text-slate-900">
                      {[preInspection.exif.cameraMake, preInspection.exif.cameraModel]
                        .filter(Boolean)
                        .join(' ') || 'Unavailable'}
                    </span>
                  </div>
                  <div>
                    Captured At:{' '}
                    <span className="font-mono text-slate-900">
                      {preInspection.exif.capturedAt || 'Unavailable'}
                    </span>
                  </div>
                  <div>
                    GPS: <span className="text-slate-900">{preInspection.exif.gpsSummary}</span>
                  </div>
                  {preInspection.forensics && (
                    <div>
                      dHash Fingerprint:{' '}
                      <span className="font-mono text-slate-900">
                        {preInspection.forensics.perceptualHash}
                      </span>{' '}
                      · Duplicate Matches:{' '}
                      <span className="font-mono text-slate-900">
                        {preInspection.duplicateMatches ?? 0}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {preInspection.vision && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700">Computer Vision & OCR</h3>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {preInspection.vision.description}
                </p>
                <div className="text-xs text-slate-600">
                  Objects:{' '}
                  <span className="text-slate-900">
                    {preInspection.vision.objects.join(', ') || 'None noted'}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  OCR Text ({preInspection.vision.ocrConfidence}% conf):{' '}
                  <span className="font-mono text-slate-900">
                    {preInspection.vision.ocrText || 'No visible text'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
