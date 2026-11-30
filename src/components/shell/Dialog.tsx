"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Action row pinned to the bottom; the primary action goes last (right). */
  footer?: ReactNode;
  /** Max width on desktop. Defaults to 40rem. */
  widthClass?: string;
}

/**
 * Native <dialog> opened with showModal(): the browser traps focus, makes the page
 * inert and handles Esc. Centred modal from 820px, bottom sheet below.
 */
export function Dialog({ open, onClose, title, children, footer, widthClass = "desk:max-w-[40rem]" }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop lands on the <dialog> element itself
        if (event.target === event.currentTarget) onClose();
      }}
      className={`app-dialog m-0 mt-auto max-h-[88dvh] w-full max-w-none rounded-t-[18px] border border-line bg-card p-0 text-ink shadow-lift desk:m-auto desk:w-[calc(100%-2rem)] desk:rounded-[18px] ${widthClass}`}
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <h2 id={titleId} className="min-w-0 flex-1 text-lg font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="grid size-10 shrink-0 place-items-center rounded-[10px] text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
        ) : null}
      </div>
    </dialog>
  );
}
