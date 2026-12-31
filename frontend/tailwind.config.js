/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#0B1F3A",
          800: "#102A4D",
          900: "#0B1F3A",
          950: "#071528",
        },
        brand: {
          blue: "#2563EB",
          "blue-hover": "#1D4ED8",
          teal: "#14B8A6",
          "teal-soft": "#CCFBF1",
        },
        surface: {
          DEFAULT: "#F4F7FB",
          muted: "#EDF2F8",
        },
      },
      fontFamily: {
        sans: ["Inter", "Poppins", "system-ui", "sans-serif"],
        display: ["Poppins", "Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 18px 45px -20px rgba(11, 31, 58, 0.14), 0 4px 12px -4px rgba(11, 31, 58, 0.06)",
        soft: "0 8px 24px -10px rgba(11, 31, 58, 0.10)",
      },
      borderRadius: {
        card: "1.25rem",
      },
    },
  },
  plugins: [],
};
