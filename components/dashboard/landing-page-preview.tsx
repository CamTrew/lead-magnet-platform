'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LeadMagnetPageView } from '@/components/lead-magnet-page-view';
import type { AccountSettings, LeadMagnet } from '@/lib/types';

export function LandingPagePreview({ account, magnet, imagePreviewUrl, onClose }: {
  account: AccountSettings; magnet: LeadMagnet; imagePreviewUrl?: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return createPortal(
    <dialog ref={dialog} aria-label="Landing page preview" onCancel={onClose}
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-auto border-0 p-0">
      <button type="button" autoFocus onClick={onClose}
        className="fixed right-3 top-3 z-50 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 shadow">
        Back to editor
      </button>
      <div onSubmitCapture={e => { e.preventDefault(); e.stopPropagation(); }}
        onClickCapture={e => { if ((e.target as Element).closest('a')) { e.preventDefault(); e.stopPropagation(); } }}>
        <LeadMagnetPageView account={account} preview leadMagnet={{ ...magnet,
          imageUrl: imagePreviewUrl || magnet.imageUrl, abTestEnabled: false, abTestVariants: [] }} />
      </div>
    </dialog>, document.body);
}
