/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#FAF6EF",
        ink: "#1B1726",
        violet: { DEFAULT: "#6C4CF1", deep: "#4B2FBF", soft: "#E7E0FD" },
        amber: { DEFAULT: "#F2A93B", soft: "#FBEED3" },
        mint: { DEFAULT: "#1F9D7A", soft: "#D8F3EA" },
        rose: { DEFAULT: "#E14B5A", soft: "#FBE3E6" },
      },
      fontFamily: {
        display: ["Sora", "system-ui", "sans-serif"],
        body: ["'IBM Plex Sans'", "system-ui", "sans-serif"],
        mono: ["'IBM Plex Mono'", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(27,23,38,0.06), 0 8px 24px rgba(27,23,38,0.08)",
        lift: "0 2px 4px rgba(27,23,38,0.08), 0 16px 40px rgba(27,23,38,0.14)",
      },
    },
  },
  plugins: [],
};
