import { useMemo } from 'react';
import { encodeQR } from 'qr';

/** The squares of the code, true is black. The ticket in 3D will draw the same ones. */
export const qrSquares = (text: string): boolean[][] => encodeQR(text, 'raw', { ecc: 'medium', border: 2 });

export function QrCode({ text, className = '' }: { text: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const squares = qrSquares(text);
    const path = squares.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
    return { size: squares.length, path };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR code of ticket ${text}`} shapeRendering="crispEdges" className={className}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
