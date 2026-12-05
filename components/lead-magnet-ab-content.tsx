'use client';

import { LandingImageFrame } from './landing-image-frame';
import { useEffect, useState } from 'react';
import { getLeadMagnetAbVariantId } from '@/lib/lead-magnet-analytics-client';
import { leadMagnetDisplayImageUrl, leadMagnetImageSrcSet } from '@/lib/lead-magnet-images';
import type { LeadMagnet } from '@/lib/types';

function useActiveVariant(magnet: LeadMagnet) {
  const [variantId, setVariantId] = useState('control');
  useEffect(() => {
    setVariantId(getLeadMagnetAbVariantId(
      magnet.id,
      magnet.abTestEnabled ? magnet.abTestVariants.map((variant) => variant.id) : []
    ));
  }, [magnet.abTestEnabled, magnet.abTestVariants, magnet.id]);
  return magnet.abTestVariants.find((variant) => variant.id === variantId);
}

export function LeadMagnetAbText({
  className,
  control,
  field,
  magnet,
  tag = 'p',
}: {
  className: string;
  control: string;
  field: 'title' | 'subtitle';
  magnet: LeadMagnet;
  tag?: 'h1' | 'p';
}) {
  const active = useActiveVariant(magnet);
  const value = active?.[field]?.trim() || control;
  if (!value) return null;
  return tag === 'h1'
    ? <h1 className={className}>{value}</h1>
    : <p className={className}>{value}</p>;
}

export function LeadMagnetAbImage({ magnet }: { magnet: LeadMagnet }) {
  const active = useActiveVariant(magnet);
  const source = active?.imageUrl?.trim() || magnet.imageUrl;
  if (!source) return null;
  const imageUrl = leadMagnetDisplayImageUrl({ id: magnet.id, imageUrl: source, updatedAt: magnet.updatedAt, preserveAspect: !!magnet.imageLayout });
  return <LandingImageFrame src={imageUrl} srcSet={leadMagnetImageSrcSet(source, !!magnet.imageLayout)}
    alt={active?.title?.trim() || magnet.title} layout={magnet.imageLayout} />;
}
