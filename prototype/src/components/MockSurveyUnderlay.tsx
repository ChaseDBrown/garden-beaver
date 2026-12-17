import React from 'react';

interface MockSurveyUnderlayProps {
  opacity: number;
  showClutter: boolean;
}

/**
 * Procedural mock suburban plat survey underlay (80ft x 110ft coordinate space).
 * Demonstrates extraneous surveyor clutter (setbacks, utility easements, bearings,
 * stamp boxes, contours, dimensions) that first-pass AI extraction cleans away.
 */
export const MockSurveyUnderlay: React.FC<MockSurveyUnderlayProps> = ({
  opacity,
  showClutter,
}) => {
  if (opacity <= 0.01) return null;

  return (
    <g opacity={opacity} pointerEvents="none" className="survey-underlay">
      {/* Aged scanned survey paper tint */}
      <rect x={-4} y={-4} width={88} height={118} fill="#F3EFE4" />

      {/* Outer plat border */}
      <rect
        x={0.5}
        y={0.5}
        width={79}
        height={109}
        fill="none"
        stroke="#5E635B"
        strokeWidth={0.28}
      />

      {/* Original raw survey lot lines */}
      <rect
        x={4}
        y={4}
        width={72}
        height={102}
        fill="none"
        stroke="#2F3733"
        strokeWidth={0.35}
      />

      {/* Raw house + porch + driveway + walk outlines in surveyor ink */}
      <rect
        x={18}
        y={34}
        width={38}
        height={32}
        fill="url(#survey-house-hatch)"
        stroke="#3A403C"
        strokeWidth={0.28}
      />
      <rect
        x={25}
        y={66}
        width={20}
        height={7}
        fill="none"
        stroke="#3A403C"
        strokeWidth={0.22}
        strokeDasharray="0.8 0.5"
      />
      <rect
        x={56}
        y={40}
        width={16}
        height={66}
        fill="none"
        stroke="#4D534E"
        strokeWidth={0.22}
      />
      <path
        d="M 35 73 L 40 73 L 40 84 L 56 84 L 56 89 L 35 89 Z"
        fill="none"
        stroke="#4D534E"
        strokeWidth={0.2}
      />
      <rect
        x={24}
        y={21}
        width={24}
        height={13}
        fill="none"
        stroke="#4D534E"
        strokeWidth={0.2}
      />

      {/* Raw tree canopies on survey */}
      <circle cx={18} cy={86} r={14} fill="none" stroke="#4D5A4E" strokeWidth={0.22} strokeDasharray="1.4 0.8" />
      <circle cx={11} cy={51} r={9.5} fill="none" stroke="#4D5A4E" strokeWidth={0.22} strokeDasharray="1.4 0.8" />
      <circle cx={63} cy={17} r={10} fill="none" stroke="#4D5A4E" strokeWidth={0.22} strokeDasharray="1.4 0.8" />

      {/* EXTRANEOUS SURVEY CLUTTER (stripped out after AI Cleanup) */}
      {showClutter && (
        <g className="survey-clutter" opacity={0.85}>
          {/* 25 ft Front Building Setback Line */}
          <line x1={4} y1={81} x2={76} y2={81} stroke="#8B3D3D" strokeWidth={0.22} strokeDasharray="2.2 1.1" />
          <text x={7.5} y={80.2} fontSize={1.7} fill="#8B3D3D" fontFamily="JetBrains Mono, monospace">
            25.0&apos; FRONT BLDG. SETBACK LINE (R-6 ZONING)
          </text>

          {/* 10 ft Rear Utility Easement */}
          <rect x={4} y={4} width={72} height={10} fill="url(#survey-easement-hatch)" stroke="#7B5E38" strokeWidth={0.18} strokeDasharray="1.2 0.8" />
          <text x={24} y={9.5} fontSize={1.75} fill="#6E5230" fontFamily="JetBrains Mono, monospace">
            10&apos; PUBLIC UTILITY &amp; DRAINAGE EASEMENT
          </text>

          {/* Side setback lines */}
          <line x1={12} y1={4} x2={12} y2={106} stroke="#8B3D3D" strokeWidth={0.16} strokeDasharray="1.5 1.2" />
          <line x1={68} y1={4} x2={68} y2={106} stroke="#8B3D3D" strokeWidth={0.16} strokeDasharray="1.5 1.2" />

          {/* Underground electric & sewer lines */}
          <path d="M 4 60 L 18 55" stroke="#9B4D2B" strokeWidth={0.22} strokeDasharray="1.2 0.6 0.3 0.6" />
          <text x={5} y={58.8} fontSize={1.35} fill="#9B4D2B" fontFamily="JetBrains Mono, monospace">UGE</text>
          <path d="M 38 66 L 44 106" stroke="#2D667B" strokeWidth={0.22} strokeDasharray="1.6 0.6" />
          <text x={42.2} y={96} fontSize={1.35} fill="#2D667B" fontFamily="JetBrains Mono, monospace">4&quot; PVC SAN. SEWER</text>

          {/* Old contour lines */}
          <path d="M 4 24 Q 26 20 44 26 T 76 19" fill="none" stroke="#8C8371" strokeWidth={0.15} />
          <text x={56} y={22.2} fontSize={1.3} fill="#7B7363" fontFamily="JetBrains Mono, monospace">342&apos;</text>
          <path d="M 4 76 Q 30 74 52 79 T 76 75" fill="none" stroke="#8C8371" strokeWidth={0.15} />
          <text x={59} y={76.8} fontSize={1.3} fill="#7B7363" fontFamily="JetBrains Mono, monospace">340&apos;</text>
          <path d="M 4 98 Q 34 95 56 100 T 76 96" fill="none" stroke="#8C8371" strokeWidth={0.15} />
          <text x={12} y={97.2} fontSize={1.3} fill="#7B7363" fontFamily="JetBrains Mono, monospace">338&apos;</text>

          {/* Surveyor Bearing & Distance Callouts */}
          <text x={40} y={3.1} textAnchor="middle" fontSize={1.65} fill="#2E3531" fontFamily="JetBrains Mono, monospace">
            S 72°14&apos;20&quot; E  —  72.00&apos; (IRON PIPE FND)
          </text>
          <text x={40} y={108.1} textAnchor="middle" fontSize={1.65} fill="#2E3531" fontFamily="JetBrains Mono, monospace">
            N 72°14&apos;20&quot; W  —  72.00&apos;  MAPLEWOOD DRIVE (50&apos; R/W)
          </text>
          <text
            x={2.6}
            y={55}
            textAnchor="middle"
            fontSize={1.55}
            fill="#2E3531"
            fontFamily="JetBrains Mono, monospace"
            transform="rotate(-90 2.6 55)"
          >
            N 17°45&apos;40&quot; E  —  102.00&apos; (LOT 14)
          </text>
          <text
            x={77.8}
            y={55}
            textAnchor="middle"
            fontSize={1.55}
            fill="#2E3531"
            fontFamily="JetBrains Mono, monospace"
            transform="rotate(90 77.8 55)"
          >
            S 17°45&apos;40&quot; W  —  102.00&apos; (LOT 16)
          </text>

          {/* House dimension strings */}
          <text x={37} y={48} textAnchor="middle" fontSize={2.1} fill="#363D38" fontFamily="JetBrains Mono, monospace">
            2-STY FRAME RESIDENCE
          </text>
          <text x={37} y={51.2} textAnchor="middle" fontSize={1.6} fill="#505852" fontFamily="JetBrains Mono, monospace">
            #742 MAPLEWOOD DR · FIN. FL. 341.4&apos;
          </text>
          <text x={37} y={54} textAnchor="middle" fontSize={1.5} fill="#505852" fontFamily="JetBrains Mono, monospace">
            38.0&apos; × 32.0&apos; · PIN 0794-33-8812
          </text>

          {/* Cluttered Surveyor Title Block & Stamp */}
          <g transform="translate(49.5, 89.5)">
            <rect width={25.5} height={15.2} fill="#F4F0E5" stroke="#3B423D" strokeWidth={0.25} />
            <line x1={0} y1={4.2} x2={25.5} y2={4.2} stroke="#3B423D" strokeWidth={0.18} />
            <text x={1.2} y={2.8} fontSize={1.65} fontWeight="bold" fill="#2A302C" fontFamily="JetBrains Mono, monospace">
              WAKE COUNTY PLAT SURVEY
            </text>
            <text x={1.2} y={6.5} fontSize={1.3} fill="#464E49" fontFamily="JetBrains Mono, monospace">
              LOT 15 · MAPLEWOOD ESTATES
            </text>
            <text x={1.2} y={8.7} fontSize={1.25} fill="#464E49" fontFamily="JetBrains Mono, monospace">
              SCALE: 1&quot; = 20&apos; · BM 1998 PG 412
            </text>
            <text x={1.2} y={10.9} fontSize={1.2} fill="#464E49" fontFamily="JetBrains Mono, monospace">
              35.78°N, 78.64°W · PIEDMONT SURVEYING
            </text>
            <text x={1.2} y={13.5} fontSize={1.15} fill="#7B433B" fontFamily="JetBrains Mono, monospace">
              [CERTIFIED SEAL #L-4419]
            </text>
          </g>
        </g>
      )}
    </g>
  );
};
