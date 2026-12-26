import type { Config } from 'tailwindcss';

// Tailwind compilé au build (PA-09) : même thème que la configuration v0, qui était dans index.html.
export default {
  content: ['./index.html', './index.tsx', './App.tsx', './{components,pages,services,utils}/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter Variable', 'sans-serif'],
      },
      colors: {
        olive: {
          50: '#f4f7f2',
          100: '#e3efe5',
          200: '#c5dfca',
          300: '#9bc4a3',
          400: '#6fa379',
          500: '#4d8558',
          600: '#3a6943',
          700: '#2f5436',
          800: '#28442e',
          900: '#213827',
        },
      },
    },
  },
} satisfies Config;
