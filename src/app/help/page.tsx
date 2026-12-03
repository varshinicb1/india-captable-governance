import type { Metadata } from "next";
import { HelpCentre } from "@/components/help/help-centre";

export const metadata: Metadata = {
  title: "Help and glossary",
  description: "Plain-language explanations of cap table, ESOP and Indian company filing terms: CCPS, FC-GPR, ROFR, PAS-3 and more.",
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return <HelpCentre />;
}
