import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Brand & Mascot Art — AutaKimi",
  description:
    "Explore the AutaKimi Shinobi Cat mascot moods, official banners, brand palette, and downloadable SVG artwork.",
  openGraph: {
    title: "Brand & Mascot Art — AutaKimi",
    description:
      "Explore the AutaKimi Shinobi Cat mascot moods, official banners, brand palette, and downloadable SVG artwork.",
    url: "https://anasx07.github.io/AutaKimi/brand/",
  },
  alternates: {
    canonical: "https://anasx07.github.io/AutaKimi/brand/",
  },
};

export default function BrandLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
