import React from 'react';

interface Props {
  className?: string;
}

/**
 * Bespoke Lisphere emblem — Orbital Sound Sphere enclosing 3 sculpted acoustic frequency bars.
 * Designed for crisp legibility from 18px navigation headers up to splash marks.
 */
export const LisphereLogo: React.FC<Props> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Outer acoustic sphere orbit with subtle breathing gap */}
    <path
      d="M19.85 9.15A8.5 8.5 0 1 1 14.85 4.15"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      opacity="0.92"
    />
    {/* Orbital resonance spark */}
    <circle cx="18.35" cy="5.65" r="1.15" fill="currentColor" opacity="0.95" />
    {/* Three balanced acoustic waveform bars inside the sphere */}
    <path
      d="M8.75 10.25V13.75M12 7.75V16.25M15.25 10.75V13.25"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
    />
  </svg>
);
