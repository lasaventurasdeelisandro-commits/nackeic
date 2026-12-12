import React, { useState, useEffect } from 'react';

interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  rounded?: 'full' | '2xl';
  alt?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-13 h-13 text-base',
  xl: 'w-16 h-16 text-lg'
};

const BG_PALETTE = [
  'bg-cyan-700 text-cyan-50',
  'bg-sky-700 text-sky-50',
  'bg-emerald-700 text-emerald-50',
  'bg-indigo-700 text-indigo-50',
  'bg-amber-700 text-amber-50',
  'bg-rose-700 text-rose-50'
];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return BG_PALETTE[Math.abs(hash) % BG_PALETTE.length];
}

function getInitials(name?: string): string {
  const clean = (name || '').trim();
  if (!clean) return 'N';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name = 'Usuario',
  size = 'md',
  className = '',
  rounded = 'full',
  alt
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const shapeClass = rounded === '2xl' ? 'rounded-2xl' : 'rounded-full';
  const sizeClass = SIZE_CLASSES[size];

  if (!src || failed) {
    return (
      <div
        aria-label={alt || name}
        className={`${sizeClass} ${shapeClass} ${pickColor(name)} flex items-center justify-center font-bold tracking-tight select-none shrink-0 ${className}`}
      >
        {getInitials(name)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} ${shapeClass} object-cover shrink-0 ${className}`}
    />
  );
};
