export interface DemoGoogleProfile {
  id: string;
  email: string;
  name: string;
  role: "ca_cs" | "founder";
  firmName: string;
  subtitle: string;
}

export const DEMO_GOOGLE_PROFILES: DemoGoogleProfile[] = [
  {
    id: "partner-cacs",
    email: "ananya.kulkarni@mehtakulkarni.demo",
    name: "CS Ananya Kulkarni",
    role: "ca_cs",
    firmName: "Mehta & Kulkarni CA/CS Associates (Synthetic Demo)",
    subtitle: "Managing Partner · Practicing Company Secretary",
  },
  {
    id: "founder-kaveri",
    email: "rohan.deshmukh@kaveriagritech.demo",
    name: "Rohan Deshmukh",
    role: "founder",
    firmName: "Kaveri Agritech Pvt Ltd (Synthetic Demo)",
    subtitle: "Co-Founder & CEO · Seed → Series A",
  },
  {
    id: "partner-ca",
    email: "siddharth.mehta@mehtakulkarni.demo",
    name: "CA Siddharth Mehta",
    role: "ca_cs",
    firmName: "Mehta & Kulkarni CA/CS Associates (Synthetic Demo)",
    subtitle: "FEMA & Valuation Advisory Partner",
  },
];
