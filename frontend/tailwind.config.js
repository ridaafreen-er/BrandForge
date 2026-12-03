const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: {
      paper: v("paper"), card: v("card"), side: v("side"), ink: v("ink"), mute: v("mute"), rule: v("rule"),
      ultra: v("ultra"), "ultra-soft": v("ultra-soft"), mark: "#E4FF52", "mark-ink": "#17171F", ok: v("ok"), bad: v("bad"),
    },
    fontFamily: { display: ["var(--font-display)", "sans-serif"], body: ["var(--font-body)", "sans-serif"] },
    keyframes: {
      rise: { from: { transform: "translateY(18px)", opacity: "0" }, to: { transform: "translateY(0)", opacity: "1" } },
      sweep: { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(250%)" } },
    },
    animation: { rise: "rise .7s cubic-bezier(.2,.7,.2,1) both", sweep: "sweep 1.4s ease-in-out infinite" },
  } },
  plugins: [],
};
