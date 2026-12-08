'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface ModalPortalProps {
  children: React.ReactNode;
  onBackdropClick?: () => void;
  zIndexClass?: string;
  backdropClassName?: string;
}

/**
 * Renders dialog overlays at document.body level above fixed layout shells
 * while keeping tall modals vertically centered and scrollable on short viewports.
 */
export default function ModalPortal({
  children,
  onBackdropClick,
  zIndexClass = 'z-[100]',
  backdropClassName = 'bg-slate-900/60 backdrop-blur-sm',
}: ModalPortalProps) {
  const isClient = useIsClient();

  useEffect(() => {
    if (!onBackdropClick) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onBackdropClick();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBackdropClick]);

  if (!isClient) return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} ${backdropClassName} overflow-y-auto overscroll-contain p-3 sm:p-4 flex`}
      onClick={(e) => {
        if (e.target === e.currentTarget && onBackdropClick) {
          onBackdropClick();
        }
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="m-auto w-full flex justify-center"
        onClick={(e) => {
          if (e.target === e.currentTarget && onBackdropClick) {
            onBackdropClick();
          }
        }}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
