import React, { useState } from 'react';
import { Utensils } from 'lucide-react';

interface FoodVisualProps {
  src?: string;
  alt: string;
  accentColor?: string;
  className?: string;
}

export const FoodVisual: React.FC<FoodVisualProps> = ({
  src,
  alt,
  accentColor = '#059669',
  className = 'w-full h-36',
}) => {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <div className={`relative overflow-hidden bg-slate-100 dark:bg-slate-800 ${className}`}>
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden flex flex-col items-center justify-center text-center p-4 bg-slate-100 dark:bg-slate-800/80 ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 20% 20%, ${accentColor}26, transparent 60%)`,
      }}
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center mb-2 bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700"
        style={{ color: accentColor }}
      >
        <Utensils className="w-5 h-5" />
      </div>
      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 line-clamp-2 max-w-[16ch]">
        {alt}
      </span>
    </div>
  );
};
