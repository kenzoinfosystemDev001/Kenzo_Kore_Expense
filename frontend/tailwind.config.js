/** @type {import('tailwindcss').Config} */

/*
 * Kenzo Kore design tokens.
 * Primary navy = brand / navigation, teal = primary actions,
 * semantic colours only for statuses and feedback.
 */
const navy = {
  50: '#EEF2F7',
  100: '#D9E1EC',
  200: '#B3C2D6',
  300: '#8098B6',
  400: '#4F6A8E',
  500: '#2E4766',
  600: '#1D3352',
  700: '#14243A', // Primary Navy
  800: '#0F1B2C',
  900: '#0A1320',
  DEFAULT: '#14243A',
};

const teal = {
  50: '#F0FDFA',
  100: '#CCFBF1',
  200: '#99F6E4',
  300: '#5EEAD4',
  400: '#2DD4BF',
  500: '#14B8A6',
  600: '#0D9488',
  700: '#0F766E', // Secondary Teal (primary actions)
  800: '#115E59',
  900: '#134E4A',
  DEFAULT: '#0F766E',
};

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy,
        teal,
        primary: teal,
        canvas: '#F4F7FA', // Main background
        surface: '#FFFFFF', // Card background
        ink: '#14243A', // Primary text
        muted: '#64748B', // Secondary text
        line: '#E2E8F0', // Borders
        success: { DEFAULT: '#16A34A', soft: '#F0FDF4', border: '#BBF7D0', strong: '#15803D' },
        warning: { DEFAULT: '#D97706', soft: '#FFFBEB', border: '#FDE68A', strong: '#B45309' },
        danger: { DEFAULT: '#DC2626', soft: '#FEF2F2', border: '#FECACA', strong: '#B91C1C' },
        info: { DEFAULT: '#2563EB', soft: '#EFF6FF', border: '#BFDBFE', strong: '#1D4ED8' },

        // Legacy aliases kept so any older markup still renders in-palette
        brand: {
          purple: teal,
          cyan: teal,
          orange: teal,
          dark: navy,
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }], // 11px
      },
      boxShadow: {
        card: '0 1px 2px rgba(20, 36, 58, 0.04), 0 1px 3px rgba(20, 36, 58, 0.06)',
        raised: '0 4px 12px rgba(20, 36, 58, 0.08), 0 1px 3px rgba(20, 36, 58, 0.06)',
        overlay: '0 20px 40px -8px rgba(20, 36, 58, 0.25)',
      },
      borderRadius: {
        card: '10px',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'slide-up': 'slide-up 160ms ease-out',
      },
    },
  },
  plugins: [],
};
