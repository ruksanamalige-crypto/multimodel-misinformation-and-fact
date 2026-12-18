import { useEffect, useState } from 'react';

interface OpenApiSpec {
  info?: { title?: string; version?: string; description?: string };
  paths?: Record<string, Record<string, { summary?: string }>>;
}

export function HelpPage() {
  const [apiSpec, setApiSpec] = useState<OpenApiSpec | null>(null);

  useEffect(() => {
    fetch('/api/docs/openapi.json')
      .then((res) => res.json())
      .then((data) => setApiSpec(data as OpenApiSpec))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Help & Documentation</h1>
        <p className="text-sm text-slate-600 mt-1">
          Beginner-friendly guide for verifying images, interpreting verdicts, and configuring
          optional external APIs.
        </p>
      </div>

      {/* Step-by-step User Guide */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">How to Verify an Image & Caption</h2>
        <ol className="space-y-2.5 text-sm text-slate-700 list-decimal pl-5">
          <li>
            Sign in with your Google account using the button in the top header so your
            verification records and history are securely saved to your Cloud SQL workspace.
          </li>
          <li>
            Open <strong>Upload & Verify</strong>, drag and drop a JPEG, PNG, or WebP image (up to
            10 MB), and paste the accompanying caption, headline, or social media post.
          </li>
          <li>
            Optionally inspect <strong>EXIF & Hash</strong> or <strong>Vision & OCR</strong> first,
            or click <strong>Verify Image & Caption</strong> to run all five verification stages.
          </li>
          <li>
            Review the verdict, confidence breakdown, temporal/geographic checks, and external
            evidence links on the <strong>Results</strong> page, then download the PDF report.
          </li>
        </ol>
      </section>

      {/* REST API Reference */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-base font-semibold text-slate-900">REST API Endpoints</h2>
          <a
            href="/api/docs/openapi.json"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-blue-700 hover:underline"
          >
            Open raw OpenAPI JSON
          </a>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-medium">Method</th>
                <th className="py-2.5 px-3 font-medium">Endpoint</th>
                <th className="py-2.5 px-3 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {apiSpec?.paths &&
                Object.entries(apiSpec.paths).flatMap(([route, methods]) =>
                  Object.entries(methods).map(([method, meta]) => (
                    <tr key={`${method}-${route}`}>
                      <td className="py-2.5 px-3 font-mono font-semibold text-blue-900 uppercase">
                        {method}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-800">{route}</td>
                      <td className="py-2.5 px-3 text-slate-600">{meta.summary}</td>
                    </tr>
                  )),
                )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Known Limitations & Optional Keys */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Optional Integrations & Known Limitations
        </h2>
        <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4 leading-relaxed">
          <li>
            <strong>Gemini API (Required):</strong> Powers Vision, OCR, claim extraction, Google
            Search grounding, and multimodal verdict synthesis via <code>GEMINI_API_KEY</code>.
          </li>
          <li>
            <strong>Google Fact Check Tools & Programmable Search (Optional):</strong> Add{' '}
            <code>GOOGLE_FACT_CHECK_API_KEY</code>, <code>SEARCH_API_KEY</code>, and{' '}
            <code>SEARCH_ENGINE_ID</code> in Settings &gt; Secrets to supplement Gemini Search
            grounding.
          </li>
          <li>
            <strong>Reverse Image Search:</strong> Automated reverse-image-search APIs require
            external paid credentials; manual Google Lens and TinEye links are provided instead.
          </li>
          <li>
            <strong>Data Retention:</strong> Uploaded images are automatically scheduled for cleanup
            after 30 days.
          </li>
        </ul>
      </section>
    </div>
  );
}
