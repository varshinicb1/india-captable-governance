import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, validateSessionToken } from "@/lib/security/auth";
import { Landing } from "@/components/marketing/landing";
import { FAQ } from "@/components/marketing/faq-data";
import { PAID_PLANS, PLANS } from "@/lib/billing/catalog";
import { SITE, SITE_URL } from "@/lib/site";
import { FILM } from "@/components/marketing/film-data";
import { COMPANY } from "@/lib/legal/company";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: SITE.title },
  alternates: { canonical: "/" },
};

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function structuredData() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE.legalName,
      brand: { "@type": "Brand", name: SITE.name, logo: `${SITE_URL}/brand/logo.svg` },
      url: SITE_URL,
      logo: `${SITE_URL}/brand/logo.svg`,
      legalName: COMPANY.legalName,
      address: {
        "@type": "PostalAddress",
        streetAddress: COMPANY.registeredOffice.lines.slice(0, 2).join(", "),
        addressLocality: COMPANY.registeredOffice.city,
        addressRegion: COMPANY.registeredOffice.state,
        postalCode: COMPANY.registeredOffice.pin,
        addressCountry: "IN",
      },
      contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: SITE.supportEmail, areaServed: ["IN", "US"] },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE.name,
      url: SITE_URL,
      inLanguage: "en-IN",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE.name,
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Cap table and secretarial compliance",
      operatingSystem: "Web",
      url: SITE_URL,
      description: SITE.description,
      publisher: { "@id": `${SITE_URL}/#organization` },
      offers: PAID_PLANS.map((code) => ({
        "@type": "Offer",
        name: PLANS[code].name,
        price: PLANS[code].basePricePaise / 100,
        priceCurrency: "INR",
        url: `${SITE_URL}/pricing`,
      })),
      featureList: PLANS.practice_pro.highlights.join("; "),
    },
    {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: FILM.name,
      description: FILM.description,
      thumbnailUrl: [`${SITE_URL}${FILM.sources.light.poster}`],
      contentUrl: `${SITE_URL}${FILM.sources.light.mp4}`,
      uploadDate: "2026-12-03",
      duration: `PT${FILM.duration}S`,
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];
}

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (await validateSessionToken(token).catch(() => null)) {
    redirect("/dashboard");
  }
  return (
    <>
      <script
        type="application/ld+json"
        // JSON.stringify output escaped for safe embedding in a script tag
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData()).replace(/</g, "\\u003c") }}
      />
      <Landing firmPriceInr={inr(PLANS.starter.basePricePaise / 100)} />
    </>
  );
}
