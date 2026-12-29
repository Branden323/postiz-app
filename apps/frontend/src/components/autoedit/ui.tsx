'use client';

// AutoEdit (fork addition): small shared pieces of the editor's look.
import { FC, ReactNode, useId, useState } from 'react';
import clsx from 'clsx';

export const card = 'rounded-[12px] border border-newTableBorder bg-newBgColorInner';
export const button =
  'h-[34px] px-[12px] rounded-[8px] bg-btnSimple text-[13px] border border-newTableBorder hover:bg-boxHover disabled:opacity-50';
export const primary =
  'h-[40px] px-[18px] rounded-[8px] bg-btnPrimary text-white font-[600] hover:opacity-90 disabled:opacity-50';

const PATHS = {
  chevron: <path d="m9 6 6 6-6 6" />,
  back: <path d="m15 6-6 6 6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  bot: (
    <>
      <rect x="4" y="8" width="16" height="12" rx="3" />
      <path d="M12 8V4M9 13v2M15 13v2" />
    </>
  ),
  film: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M8 5v14M16 5v14M3 12h18" />
    </>
  ),
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12 5 5 9-10" />,
  zoom: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4M11 8v6M8 11h6" />
    </>
  ),
  mute: <path d="M4 9v6h4l5 4V5L8 9H4ZM17 9l5 6M22 9l-5 6" />,
};

export const Icon: FC<{ name: keyof typeof PATHS; size?: number; className?: string }> = ({ name, size = 16, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={clsx('shrink-0', className)}
  >
    {PATHS[name]}
  </svg>
);

/** A row that opens to show more: "Adjust cuts ›". */
export const Disclosure: FC<{ title: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }> = ({
  title,
  hint,
  children,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="w-full min-h-[48px] px-[18px] flex items-center gap-[10px] text-start hover:bg-boxHover"
      >
        <span className="text-[14px] font-[600] shrink-0">{title}</span>
        <span className="flex-1 min-w-0 truncate text-end text-[13px] text-textItemBlur">{hint}</span>
        <Icon name="chevron" className={clsx('text-textItemBlur transition-transform', open && 'rotate-90')} />
      </button>
      {open ? (
        <div id={id} className="px-[18px] pt-[4px] pb-[18px]">
          {children}
        </div>
      ) : null}
    </div>
  );
};
