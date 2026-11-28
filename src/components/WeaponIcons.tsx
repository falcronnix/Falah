import React from 'react';
import { WeaponId } from '../game/types';

export const WeaponSvgIcon: React.FC<{ weaponId: WeaponId; className?: string }> = ({
  weaponId,
  className = 'w-14 h-6',
}) => {
  switch (weaponId) {
    case 'sniper':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M4 17H22L28 13H54V15H76V17H54L50 20H39L36 25H31L33 20H22L10 24H4V17Z" fill="currentColor" />
          <rect x="30" y="7" width="18" height="4" rx="1" fill="currentColor" />
          <rect x="35" y="11" width="2" height="2" fill="currentColor" />
          <rect x="42" y="11" width="2" height="2" fill="currentColor" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M6 16L22 13H68V16H52V19H32L24 24H18L21 19H8L6 16Z" fill="currentColor" />
          <rect x="36" y="17" width="16" height="3.5" rx="1" fill="currentColor" opacity="0.75" />
        </svg>
      );
    case 'smg':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M14 14H56V16H68V18H56V20H44L41 26H36L38 20H31L28 26H23L25 20H14V14Z" fill="currentColor" />
          <rect x="32" y="9" width="10" height="3.5" rx="1" fill="currentColor" />
        </svg>
      );
    case 'pistol':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M22 9H56V14H39L35 24H27L30 14H22V9Z" fill="currentColor" />
          <rect x="39" y="14" width="6" height="3" fill="currentColor" opacity="0.6" />
        </svg>
      );
    case 'lmg':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M6 15H22L26 11H56V13H74V16H56V19H46V24H33V19H23L12 23H6V15Z" fill="currentColor" />
          <rect x="28" y="6" width="14" height="3.5" rx="1" fill="currentColor" />
          <path d="M58 19L63 25H66L61 19" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'grenade':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <rect x="35" y="4" width="10" height="4" rx="1" fill="currentColor" />
          <ellipse cx="40" cy="17" rx="8" ry="9" fill="currentColor" />
          <path d="M45 6H51L53 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="33" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'ak_rifle':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M5 17L22 14H54V15.5H74V17.5H54L50 19H44L48 26H42L38 19H31L28 24H23L25 19H12L5 22V17Z" fill="currentColor" />
          <rect x="30" y="10" width="9" height="3" rx="1" fill="currentColor" />
        </svg>
      );
    case 'smoke_grenade':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <rect x="33" y="6" width="14" height="17" rx="2" fill="currentColor" />
          <rect x="36" y="3" width="8" height="3" rx="1" fill="currentColor" />
          <path d="M33 12H47M33 17H47" stroke="#09090b" strokeWidth="1.5" />
          <path d="M45 5H50L52 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'flashbang':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <rect x="34" y="6" width="12" height="17" rx="3" fill="currentColor" />
          <rect x="37" y="3" width="6" height="3" fill="currentColor" />
          <circle cx="40" cy="11.5" r="1.4" fill="#09090b" />
          <circle cx="40" cy="16.5" r="1.4" fill="#09090b" />
          <path d="M44 5H49L51 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'combat_knife':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M16 17L28 13L58 10L48 18L29 19L19 22L16 17Z" fill="currentColor" />
          <circle cx="17" cy="19" r="3.5" stroke="currentColor" strokeWidth="2.2" />
        </svg>
      );
    case 'katana':
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M8 17L24 16L74 10L69 14L24 19L8 20V17Z" fill="currentColor" />
          <rect x="22" y="11" width="3" height="12" rx="1" fill="currentColor" />
        </svg>
      );
    default:
      // assault_rifle
      return (
        <svg viewBox="0 0 80 28" fill="none" className={className} aria-hidden="true">
          <path d="M6 14H22L25 12H55V14.5H74V16.5H55V18.5H45L44 25H38L39 18.5H31L28 24H23L25 18.5H6V14Z" fill="currentColor" />
          <rect x="30" y="8" width="12" height="3" rx="1" fill="currentColor" />
        </svg>
      );
  }
};

export const ArenaEmblemSvg: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <polygon
      points="32,4 58,18 58,46 32,60 6,46 6,18"
      fill="#11151e"
      stroke="#f59e0b"
      strokeWidth="2.5"
    />
    <polygon
      points="32,12 50,22 50,42 32,52 14,42 14,22"
      stroke="#38bdf8"
      strokeOpacity="0.45"
      strokeWidth="1.5"
    />
    <path d="M32 16L43 38H36.5L32 28.5L27.5 38H21L32 16Z" fill="#f59e0b" />
    <rect x="26" y="41" width="12" height="3.5" fill="#f8fafc" />
  </svg>
);
