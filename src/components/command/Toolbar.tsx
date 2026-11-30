"use client";

import { LayoutDashboard, ListFilter, type LucideIcon } from "lucide-react";

/** Uploading a new document lives in the "ยื่นตรวจแผนขุด" tab, so it has no button here. */
export interface ToolbarProps {
  filterCount: number;
  onOpenFilters: () => void;
  onOpenDashboard: () => void;
}

/* px minimums keep 44x44 targets in every text-size mode */
const ICON_BUTTON =
  "relative grid size-11 min-h-[44px] min-w-[44px] place-items-center rounded-[10px] text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink";

function IconButton({
  label,
  icon: Icon,
  onClick,
  badge,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={`group ${ICON_BUTTON}`}>
      <Icon size={20} aria-hidden="true" />
      {badge ? (
        <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 font-mono text-[0.62rem] leading-none text-white">
          {badge}
          <span className="sr-only"> ตัวกรองที่ใช้อยู่</span>
        </span>
      ) : null}
      {/* Visible name on hover and keyboard focus, so the icons are never a guessing game */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-full z-20 mt-2 -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-ink px-2 py-1 text-xs font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
      </span>
    </button>
  );
}

/** Top-left floating capsule over the map: filter and dashboard. */
export function Toolbar({ filterCount, onOpenFilters, onOpenDashboard }: ToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="เครื่องมือศูนย์บัญชาการ"
      className="flex w-max items-center gap-1 rounded-[14px] border border-line bg-card p-1 shadow-float"
    >
      <IconButton label="ตัวกรองเคส" icon={ListFilter} onClick={onOpenFilters} badge={filterCount} />
      <IconButton label="แดชบอร์ดภาพรวม" icon={LayoutDashboard} onClick={onOpenDashboard} />
    </div>
  );
}
