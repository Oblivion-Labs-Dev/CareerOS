import type { Metadata } from "next";
import { Geist, Instrument_Serif, Inter, JetBrains_Mono, Outfit, Plus_Jakarta_Sans } from "next/font/google";
import NextTopLoader from "nextjs-toploader";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";
import "./career-system.css";
import "./cos-design-system.css";
import "./cos-refine.css";
import "./product-polish.css";
import "./reference-match.css";
import "./cos-light-mode.css";
// Last: re-expresses the global classes the 37 pages already use in the shared
// token language, so the whole app inherits one design language at once.
import "./design-language.css";
import "./cinematic-atmosphere.css";
// Blended Glass Morphism + Botanical Jade 2.5D Claymorphism, scoped to
// html[data-material="matte"] (always set on <html> below); loads last so its
// frosted glass surfaces and ambient backdrop win over atmospheric defaults.
import "./matte-material.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

/**
 * The Editorial precision stack.
 *
 * Three faces, each with one job, because the previous single-face setup
 * (Inter for everything) gave the interface no voice and no way to signal
 * hierarchy except size.
 *
 * - Geist carries body and UI text. Neutral like Inter but drawn tighter, so
 *   dense tables read better at small sizes.
 * - Instrument Serif carries display headings only. This is where the
 *   personality lives; used sparingly it reads as considered rather than
 *   decorative.
 * - JetBrains Mono carries figures. This product is numbers-dense — counts,
 *   percentages, match scores, countdowns — and it has real tabular numerals,
 *   so digits stop shifting width as values animate.
 *
 * Inter stays loaded: 37 pages still reference --font-inter, and swapping that
 * out underneath them is a separate change from introducing the new stack.
 */
const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-figure",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CareerOS · a product of Oblivion Labs",
  description: "CareerOS by Oblivion Labs: a free, self-hosted job-search assistant that finds, ranks, fills and tracks applications for any role.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      data-material="matte"
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${outfit.variable} ${geist.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable} ${plusJakartaSans.variable}`}
    >
      <body className={geist.className}>
        {/* Set visual preferences before first paint to avoid theme/material flashes. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.atmosphere=localStorage.getItem("careeros.atmosphere")==="standard"?"standard":"cinematic"}catch(e){document.documentElement.dataset.atmosphere="cinematic"}`,
          }}
        />
        <NextTopLoader color="var(--accent)" height={2} showSpinner={false} shadow={false} crawlSpeed={120} speed={180} zIndex={2000} />
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
