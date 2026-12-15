import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * App mark: a white bolt with an outlined "twin" bolt behind it on a cyan-to-blue squircle.
 * Same artwork as the app icons (public/icons/logo-full.svg, rendered by scripts/render-icons.cjs).
 */
export function Logo({ className }: { className?: string }) {
  const id = useId();
  const bolt = "M566 136 L300 548 H478 L420 888 L724 452 H540 Z";
  const squircle = "M300 0H724C930 0 1024 94 1024 300V724C1024 930 930 1024 724 1024H300C94 1024 0 930 0 724V300C0 94 94 0 300 0Z";
  return (
    <svg viewBox="0 0 1024 1024" className={cn("size-8 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2fd8f0" />
          <stop offset=".55" stopColor="#1e7cf2" />
          <stop offset="1" stopColor="#1746c9" />
        </linearGradient>
        <radialGradient id={`${id}sh`} cx=".3" cy="0" r="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".35" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={squircle} fill={`url(#${id}bg)`} />
      <path d={squircle} fill={`url(#${id}sh)`} />
      <g transform="translate(-26 0)">
        <path d={bolt} transform="translate(70 -34)" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="26" strokeLinejoin="round" />
        <path d={bolt} fill="#fff" stroke="#fff" strokeWidth="40" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
