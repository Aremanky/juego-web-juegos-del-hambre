/** Glifos propios de objetos (SVG de trazo, sin emojis ni iconos de terceros). */
export function Glifo({ tipo, size = 22 }: { tipo: string; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (tipo) {
    case 'sarten':
      return (
        <svg {...p}>
          <circle cx="9" cy="10" r="6.5" fill="currentColor" fillOpacity={0.28} />
          <circle cx="9" cy="10" r="3.5" strokeWidth={1.2} />
          <path d="M14 15 20.5 21.5" strokeWidth={3.2} />
        </svg>
      );
    case 'arco':
      return (
        <svg {...p}>
          <path d="M6 3c8 3 8 15 0 18" />
          <path d="M6 3v18" strokeWidth={1.2} />
          <path d="M6 12h14M17 9l3 3-3 3" />
        </svg>
      );
    case 'lanza':
      return (
        <svg {...p}>
          <path d="M4 20 16 8" />
          <path d="M14 4h6v6l-4-2z" fill="currentColor" />
        </svg>
      );
    case 'bomba':
      return (
        <svg {...p}>
          <circle cx="10" cy="14" r="6.5" />
          <path d="M14.5 9.5 17 7c1-1 2.5-1 3 0" />
          <path d="M21 4l-1 1M19 2.5V4M22.5 6H21" strokeWidth={1.5} />
        </svg>
      );
    case 'flechas':
      return (
        <svg {...p}>
          <path d="M4 20 18 6M15 5h4v4" />
          <path d="M4 15 13 6" strokeWidth={1.4} />
        </svg>
      );
    case 'pan':
      return (
        <svg {...p}>
          <ellipse cx="12" cy="13" rx="9" ry="6" />
          <path d="M9 10l-1.5 3M13 9l-1.5 3M17 10l-1.5 3" strokeWidth={1.5} />
        </svg>
      );
    case 'botiquin':
      return (
        <svg {...p}>
          <rect x="3" y="6" width="18" height="13" rx="2" />
          <path d="M12 9v7M8.5 12.5h7" />
          <path d="M9 6V4h6v2" />
        </svg>
      );
    case 'rodar':
      return (
        <svg {...p}>
          <path d="M20 12a8 8 0 1 1-3-6.2" />
          <path d="M17 2v4h-4" />
        </svg>
      );
    case 'mano':
      return (
        <svg {...p}>
          <path d="M7 12V6a1.5 1.5 0 0 1 3 0v5M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12V8a1.5 1.5 0 0 1 3 0v6c0 4-3 7-7 7s-6-2-7.5-5L3 13a1.5 1.5 0 0 1 2.5-1.5L7 13" />
        </svg>
      );
    case 'escudo':
      return (
        <svg {...p}>
          <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
        </svg>
      );
    case 'cambiar':
      return (
        <svg {...p}>
          <path d="M4 8h13l-3-3M20 16H7l3 3" />
        </svg>
      );
    default:
      // Puños.
      return (
        <svg {...p}>
          <circle cx="8" cy="13" r="4" />
          <circle cx="16" cy="11" r="4" />
        </svg>
      );
  }
}
