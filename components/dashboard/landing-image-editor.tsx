'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import pageStyles from '@/components/lead-magnet-page-view.module.css';
import { LandingImageFrame } from '@/components/landing-image-frame';
import { defaultLandingImageLayout, type LandingImageLayout } from '@/lib/landing-image-layout';
import { leadMagnetImageSrcSet, optimiseLeadMagnetImageUrl } from '@/lib/lead-magnet-images';

function ImageSlider({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  return <label className="grid gap-1 text-sm">
    <span className="flex justify-between gap-2">{label}<span className="tabular-nums">{value}%</span></span>
    <input type="range" min={min} max={max} value={value}
      aria-label={label} onChange={e => onChange(Number(e.target.value))} className="w-full accent-current" />
  </label>;
}

type ImageEditorProps = {
  imageUrl: string; title: string; layout?: LandingImageLayout | null;
  onChange: (layout: LandingImageLayout | null) => void;
};

export function LandingImageEditor({ imageUrl, title, layout, onChange, onReplace, onRemove }: ImageEditorProps & {
  onReplace: () => void; onRemove: () => void;
}) {
  return <ImageFramingControls imageUrl={imageUrl} title={title} layout={layout} onChange={onChange}
    actions={<div className="flex flex-wrap gap-4 border-t border-ink-200 pt-2 text-sm">
      <button type="button" onClick={onReplace}>Replace image</button>
      <button type="button" disabled={!layout} className="disabled:opacity-50" onClick={() => onChange(null)}>Reset framing</button>
      <button type="button" className="ml-auto text-red-600" onClick={onRemove}>Remove</button>
    </div>} />;
}

function ImageFramingControls({ imageUrl, title, layout, onChange, actions }: ImageEditorProps & {
  actions?: React.ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const settings = layout || defaultLandingImageLayout;
  const drag = useRef<{ pointer: number; left: number; top: number; x: number; y: number; overflowX: number; overflowY: number } | null>(null);
  const patch = (change: Partial<LandingImageLayout>) => onChange({ ...settings, ...change });
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    const img = frame.current?.querySelector('img');
    if (settings.fit !== 'cover' || !img?.naturalWidth || event.button !== 0) return;
    const scale = Math.max(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight) * settings.zoom / 100;
    drag.current = { pointer: event.pointerId, left: event.clientX, top: event.clientY, x: settings.x, y: settings.y,
      overflowX: img.naturalWidth * scale - img.clientWidth, overflowY: img.naturalHeight * scale - img.clientHeight };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || event.pointerId !== start.pointer) return;
    const focal = (origin: number, delta: number, overflow: number) =>
      overflow < 1 ? origin : Math.round(Math.max(0, Math.min(100, origin - delta * 100 / overflow)));
    patch({ x: focal(start.x, event.clientX - start.left, start.overflowX), y: focal(start.y, event.clientY - start.top, start.overflowY) });
  }
  const controls = (
      <div className="space-y-4 px-3 pb-3">
        <div role="group" aria-label="Image fit" className="flex gap-1">
          {(['contain', 'cover'] as const).map(fit => <button key={fit} type="button" aria-pressed={settings.fit === fit}
            className="rounded-md border border-ink-200 px-3 py-1.5 text-sm aria-pressed:bg-ink-900 aria-pressed:text-white"
            onClick={() => patch({ fit })}>{fit === 'contain' ? 'Show full image' : 'Crop'}</button>)}
        </div>
        {settings.fit === 'cover' && <>
          <p className="text-xs text-ink-600">Drag the image to position the crop.</p>
          <ImageSlider label="Zoom" value={settings.zoom} min={100} max={250} onChange={zoom => patch({ zoom })} />
        </>}
        <details>
          <summary className="cursor-pointer py-1 text-sm">Size and position</summary>
          <div className="mt-3 space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={settings.width === null} onChange={e => {
                const rendered = frame.current?.querySelector('img');
                const actual = rendered && frame.current ? Math.round(rendered.clientWidth / frame.current.clientWidth * 100) : 100;
                patch({ width: e.target.checked ? null : Math.max(25, Math.min(100, actual)) });
              }} /> Automatic width
            </label>
            {settings.width !== null && <ImageSlider label="Image width" value={settings.width} min={25} max={100} onChange={width => patch({ width })} />}
            {settings.fit === 'cover' && <>
              <ImageSlider label="Horizontal position" value={settings.x} min={0} max={100} onChange={x => patch({ x })} />
              <ImageSlider label="Vertical position" value={settings.y} min={0} max={100} onChange={y => patch({ y })} />
            </>}
          </div>
        </details>
        {actions}
      </div>
  );
  return <div className="min-w-0 space-y-2">
    <div className={pageStyles.page} style={{ minHeight: 0 }}>
      <div ref={frame} className={pageStyles.media + (settings.fit === 'cover' ? ' cursor-grab touch-none active:cursor-grabbing' : '')}
        onPointerDown={startDrag} onPointerMove={moveDrag} onLostPointerCapture={() => { drag.current = null; }}>
        <LandingImageFrame src={optimiseLeadMagnetImageUrl(imageUrl, 1200, !!layout)}
          srcSet={leadMagnetImageSrcSet(imageUrl, !!layout)} alt={title} layout={layout} />
      </div>
    </div>
    {actions ? <details className="rounded-lg border border-ink-200 bg-white text-ink-800">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Adjust image</summary>
      {controls}
    </details> : controls}
  </div>;
}

export function ImageUploadDialog({ file, onApply, onCancel, uploading, saving, progress, error }: {
  file: File;
  onApply: (layout: LandingImageLayout) => void;
  onCancel: () => void;
  uploading: boolean;
  saving: boolean;
  progress: number;
  error: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [layout, setLayout] = useState<LandingImageLayout>({ ...defaultLandingImageLayout, width: 100, fit: 'cover' });

  useEffect(() => {
    const element = dialog.current;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => setSrc(url);
    image.onerror = () => setPreviewError('This file could not be opened as an image. Choose another file.');
    image.src = url;
    element?.showModal();
    return () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
      element?.close();
    };
  }, [file]);

  return <dialog ref={dialog} aria-label="Frame your image"
    onCancel={e => { e.preventDefault(); if (!uploading) onCancel(); }}
    className="m-auto max-h-[90dvh] w-[min(34rem,94vw)] overflow-y-auto rounded-2xl border border-ink-200 bg-white p-5 text-ink-900 shadow-xl backdrop:bg-black/50">
    <h2 className="mb-4 text-lg font-semibold">Frame your image</h2>
    <fieldset disabled={uploading}>
      {src && <ImageFramingControls imageUrl={src} title={file.name} layout={layout}
        onChange={next => { if (next && !uploading) setLayout(next); }} />}
    </fieldset>
    {(previewError || error) && <p role="alert" className="mt-2 text-sm text-red-600">{previewError || error}</p>}
    <div className="sticky bottom-0 flex justify-end gap-3 border-t border-ink-200 bg-white pt-3">
      <button type="button" disabled={uploading} onClick={onCancel} className="rounded-lg px-3 py-2 text-sm">Cancel</button>
      <button type="button" disabled={!src || saving || uploading} onClick={() => onApply(layout)}
        className="rounded-lg bg-ink-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {uploading ? `Uploading ${progress}%` : 'Use image'}
      </button>
    </div>
  </dialog>;
}
