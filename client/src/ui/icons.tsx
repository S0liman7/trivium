import type { ReactNode } from 'react';

/** Drawn on a 24 × 24 grid. Always decoration: the text next to an icon says what it means. */
function Icon({ children, className = 'size-6' }: { children: ReactNode; className?: string | undefined }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="square"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

type Props = { className?: string };
export const ArrowIcon = ({ className }: Props) => <Icon className={className}><path d="M3 12h17M14 5.5 20.5 12 14 18.5" /></Icon>;
export const DownIcon = ({ className }: Props) => <Icon className={className}><path d="m5 9 7 7 7-7" /></Icon>;
export const SwapIcon = ({ className }: Props) => <Icon className={className}><path d="M4 8h15M15 3.5 19.5 8 15 12.5M20 16.5H5M9 12 4.5 16.5 9 21" /></Icon>;
export const CheckIcon = ({ className }: Props) => <Icon className={className}><path d="m4.5 12.5 5 5L19.5 7" /></Icon>;
export const CrossIcon = ({ className }: Props) => <Icon className={className}><path d="m5.5 5.5 13 13M18.5 5.5l-13 13" /></Icon>;
export const ClockIcon = ({ className }: Props) => <Icon className={className}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Icon>;
export const MinusIcon = ({ className }: Props) => <Icon className={className}><path d="M5 12h14" /></Icon>;
export const PlusIcon = ({ className }: Props) => <Icon className={className}><path d="M5 12h14M12 5v14" /></Icon>;
export const PlayIcon = ({ className }: Props) => <Icon className={className}><path fill="currentColor" strokeWidth="1" d="M7 4.5v15l12.5-7.5z" /></Icon>;
export const PauseIcon = ({ className }: Props) => <Icon className={className}><path strokeWidth="4" d="M8.25 6v12M15.75 6v12" /></Icon>;
export const DownloadIcon = ({ className }: Props) => <Icon className={className}><path d="M12 3.5v12M6.5 10.5 12 16l5.5-5.5M4 20.5h16" /></Icon>;
export const WarningIcon = ({ className }: Props) => <Icon className={className}><path d="M12 3.5 22 20.5H2zM12 10v4.5M12 17.4v.1" /></Icon>;
