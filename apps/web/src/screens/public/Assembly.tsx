// spec/projects/index.md, "Story: Start a project from a prompt"
import { memo, useId } from "react"

const chart = "M102 160C123 159 133 124 163 137S202 156 223 119S254 88 272 103S311 147 336 94Q349 69 364 74"
const corners = [[0, 0], [394, 0], [0, 312], [394, 312]] as const

export const Assembly = memo(function Assembly() {
  const gridId = useId()
  const frameId = useId()
  return (
    <svg
      aria-hidden
      viewBox="0 0 640 620"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeLinecap="round"
      className="pointer-events-none absolute top-[calc(1.25rem+9.6vw)] -right-[6%] -z-10 w-[47%] -translate-y-1/2 stroke-[2.65] text-primary [mask-image:radial-gradient(ellipse_45%_50%_at_49%_50%,black_62%,transparent_100%)] sm:stroke-[1.9] md:top-1/2 md:w-[52%] md:stroke-[1.4]"
    >
      <defs>
        <pattern id={gridId} width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M28 0H0V28" strokeWidth="1" />
          <circle r="1.4" fill="currentColor" stroke="none" />
        </pattern>
        <rect id={frameId} width="394" height="312" rx="17" />
      </defs>
      <g transform="translate(0 65)" opacity=".45">
        <g transform="matrix(.87 -.32 .42 .76 81 254)">
          <rect x="-280" y="-280" width="952" height="868" fill={`url(#${gridId})`} stroke="none" opacity=".5" />
          <path d="M-160 0H550M-160 312H550M0-160V480M394-160V480" strokeDasharray="5 6" />
          <use href={`#${frameId}`} />
          {corners.map(([x, y]) => <circle key={x + y} cx={x} cy={y} r="4" fill="var(--background)" />)}
        </g>
      </g>
      <g transform="matrix(.87 -.32 .42 .76 81 254)">
        {corners.map(([x, y]) => <path key={x + y} d={`M${x} ${y}l-32 65`} strokeDasharray="3 6" opacity=".65" />)}
        <use href={`#${frameId}`} x="-15" y="31" opacity=".55" />
        <use href={`#${frameId}`} x="-6" y="12" fill="var(--background)" fillOpacity=".65" opacity=".7" />
        <use href={`#${frameId}`} fill="var(--background)" fillOpacity=".94" strokeWidth="2" />
        <use href={`#${frameId}`} fill={`url(#${gridId})`} opacity=".15" />
        <path d="M0 37H394M64 37V312" />
        {[18, 32, 46].map((x) => <circle key={x} cx={x} cy="19" r="3.8" fill="currentColor" />)}
        <rect x="111" y="12" width="172" height="14" rx="7" opacity=".55" />
        <path d="M354 14H374M354 19H374M354 24H374" />
        <g strokeDasharray="4 5" opacity=".45">
          <rect x="82" y="55" width="294" height="134" rx="10" />
          <rect x="82" y="206" width="138" height="88" rx="10" />
          <rect x="236" y="206" width="140" height="88" rx="10" />
        </g>
        <g className="opacity-0 motion-safe:animate-[guides_11s_ease-in-out_infinite]" strokeDasharray="3 5">
          <path d="M106 189l46-91M352 189l46-91M102 294l16-32M201 294l16-32M248 282l64-36M364 282l64-36" />
        </g>
        <g className="motion-safe:animate-[assemble_11s_ease-in-out_infinite] [--lift-x:-28px] [--lift-y:-16px]">
          <rect x="12" y="55" width="40" height="239" rx="10" fill="var(--background)" />
          <rect x="18" y="61" width="28" height="28" rx="6" fill="currentColor" fillOpacity=".25" />
          <path d="M25 82V74L32 68L39 74V82ZM25 102H30V107H25ZM34 102H39V107H34ZM25 111H30V116H25ZM34 111H39V116H34ZM25 141V134M32 141V128M39 141V131" strokeWidth="2" />
          <circle cx="32" cy="273" r="9" />
          <circle cx="32" cy="273" r="3" fill="currentColor" />
        </g>
        <g className="motion-safe:animate-[assemble_11s_ease-in-out_0.55s_infinite_both] [--lift-x:46px] [--lift-y:-91px]">
          <rect x="82" y="55" width="294" height="134" rx="10" fill="var(--background)" />
          <path d="M100 74H157M100 83H132" strokeWidth="3" />
          <path d="M101 110H358M101 141H358M101 172H358" strokeDasharray="3 5" opacity=".45" />
          {Array.from({ length: 11 }, (_, i) => (
            <path key={i} d={chart} transform={`translate(0 ${14 * i}) scale(1 ${1 - i * .08})`} opacity={.98 - i * .075} strokeWidth="1.35" />
          ))}
          <path d={chart} pathLength="1" strokeDasharray="1" strokeWidth="3" className="motion-safe:animate-[trace_11s_ease-in-out_infinite]" />
        </g>
        <g className="motion-safe:animate-[assemble_11s_ease-in-out_1.1s_infinite_both] [--lift-x:16px] [--lift-y:-32px]">
          <rect x="82" y="206" width="138" height="88" rx="10" fill="var(--background)" />
          {[21, 38, 28, 49, 37, 56, 45].map((height, i) => (
            <rect key={height} x={99 + 15.5 * i} y={276 - height} width="10.5" height={height} rx="2" fill="currentColor" fillOpacity=".17" />
          ))}
        </g>
        <g className="motion-safe:animate-[assemble_11s_ease-in-out_1.65s_infinite_both] [--lift-x:64px] [--lift-y:-36px]">
          <rect x="236" y="206" width="140" height="88" rx="10" fill="var(--background)" />
          <circle cx="280" cy="250" r="26" />
          <circle cx="280" cy="250" r="15" />
          <path d="M280 224A26 26 0 0 1 306 250H295A15 15 0 0 0 280 235Z" fill="currentColor" />
          <path d="M317 236H357M317 249H341M317 262H349" strokeWidth="3" />
        </g>
      </g>
    </svg>
  )
})
