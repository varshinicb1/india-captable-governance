import { PageLoader } from "@/components/brand/RiveAsset";

/**
 * The waiting screen for app pages. Each signed-in area re-exports it as its own loading.tsx. There is
 * deliberately no src/app/loading.tsx: one at the root also covers the public pages, and then their text arrives
 * hidden behind the loader until a script has run (src/lib/guides/first-html.test.ts keeps it that way).
 */
export default function AppLoading() {
  return <PageLoader />;
}
