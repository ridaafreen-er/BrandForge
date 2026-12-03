import "./globals.css";
import { Unbounded, Hanken_Grotesk } from "next/font/google";
const display = Unbounded({ subsets: ["latin"], variable: "--font-display", weight: ["400", "500", "600", "700"] });
const body = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-body" });
export const metadata = { title: "BrandForge", description: "One brand brief in. Publish-ready content for every platform out." };
// Applies the saved (or system) theme before first paint so there is no light/dark flash.
const themeScript = `try{var t=localStorage.getItem("bf-theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");if(t==="dark")document.documentElement.classList.add("dark")}catch(e){}`;
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning className={`${display.variable} ${body.variable}`}>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body>{children}</body>
  </html>;
}
