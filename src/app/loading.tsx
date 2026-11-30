import { PageLoader } from "@/components/ui/page-loader";

export default function RootLoading() {
  return (
    <PageLoader
      label="Loading Mabdaa…"
      variant="marketing"
      className="min-h-screen"
    />
  );
}
