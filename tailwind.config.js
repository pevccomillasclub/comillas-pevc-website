/** Tailwind build config (replaces the runtime CDN config that lived in index.html). */
module.exports = {
  content: ['./index.html'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['Playfair Display', 'Georgia', 'serif'],
        numeral: ['Cormorant Garamond', 'Georgia', 'serif'],
        sans: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
      },
      colors: {
        club: {
          purple: '#380538',
          purpleHighlight: '#6C146C',
          purpleDeep: '#260226',
          purpleLight: '#520E52',
          purpleSubtle: '#F8F3F8',
          purpleBorder: '#E8DCE8',
          dark: '#111827',
          muted: '#64748B',
          surface: '#FCFAFC',
          border: '#E2E8F0',
        },
      },
      animation: {
        marquee: 'marquee 32s linear infinite',
      },
      keyframes: {
        marquee: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
    },
  },
  plugins: [],
};
