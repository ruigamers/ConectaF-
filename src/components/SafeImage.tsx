import { useEffect, useState } from 'react';
import { Cross } from 'lucide-react';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#0f1c3d] via-[#132248] to-[#091124] text-blue-200/80 select-none ${className}`}
        aria-label={alt}
      >
        {fallbackLabel ? (
          <span className="font-display font-bold tracking-tight text-sm uppercase">
            {fallbackLabel.slice(0, 2)}
          </span>
        ) : (
          <Cross className="w-5 h-5 text-amber-300/80" />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
