import { PageLoader } from "@/components/ui/page-loader";

export default function AppLoading() {
  return (
    <PageLoader label="Opening workspace…" variant="app" className="min-h-full" />
  );
}
