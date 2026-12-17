import React from 'react';
import { SitePhoto } from '../types';

interface SitePhotoIllustrationProps {
  sceneKey: SitePhoto['sceneKey'];
}

/**
 * Procedural architectural/landscape illustrations standing in for uploaded Site Photos
 * so the look-and-feel prototype runs completely offline with rich visual context.
 */
export const SitePhotoIllustration: React.FC<SitePhotoIllustrationProps> = ({ sceneKey }) => {
  switch (sceneKey) {
    case 'front-maple':
      return (
        <svg viewBox="0 0 320 180" className="photo-preview-svg" role="img" aria-label="Front facade and mature red maple view">
          <defs>
            <linearGradient id="sky1" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9CC5DB" />
              <stop offset="100%" stopColor="#E6EFE7" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#sky1)" />
          {/* Gentle front lawn slope */}
          <path d="M 0 116 Q 160 110 320 124 L 320 180 L 0 180 Z" fill="#84A86D" />
          {/* Dappled shadow patch under maple */}
          <ellipse cx="98" cy="144" rx="74" ry="18" fill="#3B5B46" opacity="0.38" />
          {/* House 2-story silhouette */}
          <rect x="148" y="58" width="132" height="62" fill="#EDE7D8" stroke="#535D56" strokeWidth="1.5" />
          <polygon points="140,58 214,24 288,58" fill="#5D645E" stroke="#3D4440" strokeWidth="1.5" />
          {/* Covered Front Porch */}
          <polygon points="168,86 244,86 248,96 164,96" fill="#6F746D" />
          <rect x="172" y="96" width="68" height="24" fill="#D2C8B6" opacity="0.7" />
          {[174, 196, 218, 238].map((x) => (
            <line key={x} x1={x} y1="96" x2={x} y2="120" stroke="#F8F5EE" strokeWidth="3" />
          ))}
          {/* Windows */}
          {[164, 200, 238].map((x) => (
            <rect key={x} x={x} y="65" width="18" height="16" fill="#5C7987" stroke="#F6F2E9" strokeWidth="1.5" />
          ))}
          {/* Mature Red Maple in foreground left */}
          <path d="M 78 148 Q 82 115 76 86" stroke="#5C4A3D" strokeWidth="11" fill="none" strokeLinecap="round" />
          <path d="M 77 104 L 54 80 M 78 96 L 104 75" stroke="#5C4A3D" strokeWidth="5" strokeLinecap="round" />
          <circle cx="52" cy="64" r="34" fill="#467247" opacity="0.92" />
          <circle cx="88" cy="52" r="38" fill="#55844E" opacity="0.9" />
          <circle cx="112" cy="74" r="28" fill="#416C44" opacity="0.88" />
          <circle cx="68" cy="78" r="24" fill="#6B9457" opacity="0.7" />
          {/* Height annotation callout */}
          <line x1="292" y1="24" x2="292" y2="120" stroke="#B85D3B" strokeWidth="1.2" strokeDasharray="3 2" />
          <rect x="266" y="66" width="48" height="15" rx="3" fill="#1C3429" opacity="0.88" />
          <text x="290" y="77" textAnchor="middle" fill="#F7F5EE" fontSize="9" fontFamily="JetBrains Mono, monospace">~24 ft</text>
        </svg>
      );
    case 'front-walk':
      return (
        <svg viewBox="0 0 320 180" className="photo-preview-svg" role="img" aria-label="Sunny front walkway and driveway edge">
          <defs>
            <linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7EB6DC" />
              <stop offset="100%" stopColor="#F5ECCE" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#sky2)" />
          {/* Sun glare */}
          <circle cx="266" cy="34" r="18" fill="#FBE28A" opacity="0.9" />
          {/* Lawn sloping toward street */}
          <path d="M 0 108 L 320 118 L 320 180 L 0 180 Z" fill="#92B56E" />
          {/* Concrete driveway on right */}
          <polygon points="215,112 308,118 320,180 185,180" fill="#D8D4C9" stroke="#ABA698" strokeWidth="1.5" />
          {/* Curved front walkway */}
          <path d="M 96 112 Q 110 144 202 152 L 194 172 Q 86 164 76 112 Z" fill="#E3DFD3" stroke="#B4AFA2" strokeWidth="1.2" />
          {/* House corner */}
          <rect x="44" y="48" width="150" height="64" fill="#EFE8D9" stroke="#5E655E" strokeWidth="1.5" />
          <polygon points="36,48 119,20 202,48" fill="#5D645E" />
          {/* Slope arrow callout */}
          <path d="M 48 134 L 116 156" stroke="#B85D3B" strokeWidth="2" markerEnd="url(#arrow-sm)" />
          <rect x="28" y="156" width="98" height="16" rx="3" fill="#1C3429" opacity="0.88" />
          <text x="77" y="167" textAnchor="middle" fill="#F7F5EE" fontSize="8.5" fontFamily="JetBrains Mono, monospace">~4% gentle slope</text>
        </svg>
      );
    case 'west-fence':
      return (
        <svg viewBox="0 0 320 180" className="photo-preview-svg" role="img" aria-label="West privacy fence and overgrown cypress">
          <rect width="320" height="180" fill="#BFD4DC" />
          {/* Shaded side yard grass */}
          <rect x="0" y="118" width="320" height="62" fill="#5D7D5B" />
          {/* 6 ft Cedar Privacy Fence */}
          <rect x="18" y="76" width="160" height="58" fill="#A67E59" stroke="#6E4E34" strokeWidth="1.5" />
          {Array.from({ length: 14 }).map((_, i) => (
            <line key={i} x1={28 + i * 11} y1="76" x2={28 + i * 11} y2="134" stroke="#7E5D3E" strokeWidth="0.8" />
          ))}
          {/* Overgrown Leyland Cypress Wall */}
          <ellipse cx="95" cy="70" rx="44" ry="58" fill="#2A4D38" />
          <ellipse cx="136" cy="78" rx="36" ry="50" fill="#325940" />
          <ellipse cx="62" cy="82" rx="30" ry="44" fill="#244230" />
          {/* House west wall */}
          <rect x="218" y="34" width="102" height="96" fill="#DDD6C5" stroke="#535B55" strokeWidth="1.5" />
          {/* Heavy shade band */}
          <polygon points="88,134 235,134 218,180 28,180" fill="#263B4C" opacity="0.45" />
          <rect x="86" y="148" width="144" height="17" rx="3" fill="#1C3429" opacity="0.88" />
          <text x="158" y="159" textAnchor="middle" fill="#F7F5EE" fontSize="8.5" fontFamily="JetBrains Mono, monospace">Dense evergreen shade (~24 ft)</text>
        </svg>
      );
    case 'back-swale':
      return (
        <svg viewBox="0 0 320 180" className="photo-preview-svg" role="img" aria-label="Backyard patio and wet drainage swale">
          <rect width="320" height="180" fill="#B8D4E3" />
          {/* Rear fence */}
          <rect x="0" y="74" width="320" height="36" fill="#9E8262" stroke="#6E573F" strokeWidth="1.2" />
          {/* Sloped lawn dipping into NW swale */}
          <path d="M 0 110 Q 120 132 195 126 T 320 108 L 320 180 L 0 180 Z" fill="#6F945F" />
          {/* Damp swale depression */}
          <path d="M 24 126 Q 92 146 156 138 Q 108 164 20 156 Z" fill="#46727A" opacity="0.55" />
          {/* Flagstone patio edge */}
          <polygon points="220,126 320,122 320,180 194,180" fill="#B9B0A0" stroke="#7E776B" strokeWidth="1.2" />
          {/* Dogwood tree right background */}
          <circle cx="272" cy="58" r="34" fill="#5D8755" opacity="0.9" />
          <rect x="34" y="146" width="132" height="17" rx="3" fill="#1C3429" opacity="0.88" />
          <text x="100" y="157" textAnchor="middle" fill="#F7F5EE" fontSize="8.5" fontFamily="JetBrains Mono, monospace">Wet swale · runoff depression</text>
        </svg>
      );
  }
};
