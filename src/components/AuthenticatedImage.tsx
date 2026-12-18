import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

interface AuthenticatedImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function AuthenticatedImage({ src, alt, className = '' }: AuthenticatedImageProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);
    setBlobUrl(null);

    authFetch(src)
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load image');
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 border border-slate-200 text-slate-500 p-6 rounded-lg ${className}`}
      >
        <ImageOff className="w-8 h-8 mb-2 text-slate-400" />
        <span className="text-xs font-medium">Preview unavailable</span>
      </div>
    );
  }

  if (!blobUrl) {
    return (
      <div className={`bg-slate-100 animate-pulse rounded-lg min-h-[180px] ${className}`} />
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
