// Merge into tailwind.config.js / tailwind.config.ts
// Keep darkMode: 'class' enabled for seamless Light & Dark switching

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        heritage: {
          sand: '#FAF7F0',
          'sand-warm': '#F6F1E6',
          'sand-sidebar': '#FDFBF6',
          'sand-light': '#F1E9D2',
          emerald: '#144532',
          'emerald-hover': '#0F3526',
          'emerald-dark': '#142E21',
          'emerald-deep': '#0D1F16',
          gold: '#C5A059',
          'gold-bright': '#D4AF37',
          'gold-border': '#E6D5B8',
          'gold-soft': '#FBF3DE',
        },
      },
      fontFamily: {
        arabic: ['"IBM Plex Sans Arabic"', 'Tajawal', 'system-ui', 'sans-serif'],
      },
    },
  },
};
