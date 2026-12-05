import type { CSSProperties } from 'react';
import type { LandingImageLayout } from '@/lib/landing-image-layout';

export const landingImageSizes = '(min-width: 1024px) 520px, calc(100vw - 48px)';
const frameClass = 'magnet-image group overflow-hidden rounded-[20px] border border-gray-200/70 bg-gray-50';
const frameBackground = 'linear-gradient(135deg, #f3f6fb 0%, #ffffff 55%, #eef4fb 100%)';

export function LandingImageFrame({ src, srcSet, alt, layout }: {
  src: string;
  srcSet?: string;
  alt: string;
  layout?: LandingImageLayout | null;
}) {
  const position = layout?.fit === 'cover' ? `${layout.x}% ${layout.y}%` : 'center';
  const imageStyle: CSSProperties | undefined = layout ? {
    objectFit: layout.fit,
    objectPosition: position,
    transformOrigin: position,
    transform: layout.fit === 'cover' ? `scale(${layout.zoom / 100})` : undefined,
  } : undefined;
  const frameStyle: CSSProperties = {
    backgroundImage: frameBackground,
    width: layout?.width ? `${layout.width}%` : undefined,
    alignSelf: layout?.width ? 'center' : undefined,
  };

  return (
    <div className={frameClass} style={frameStyle}>
      <div className="relative aspect-[16/10] w-full" style={layout?.width ? { height: 'auto', aspectRatio: '16 / 10' } : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt={alt}
          className={layout ? 'h-full w-full' : 'h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]'}
          decoding="async"
          draggable={layout ? false : undefined}
          fetchPriority="high"
          height={750}
          loading="eager"
          sizes={landingImageSizes}
          src={src}
          srcSet={srcSet}
          style={imageStyle}
          width={1200}
        />
      </div>
    </div>
  );
}
