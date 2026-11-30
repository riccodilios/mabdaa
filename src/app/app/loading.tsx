import { PageLoader } from "@/components/ui/page-loader";

export default function AppLoading() {
  return (
    <PageLoader
      label="Opening workspace…"
      state="breathing"
      className="min-h-full"
    />
  );
}
