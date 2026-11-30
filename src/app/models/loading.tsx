import { PageLoader } from "@/components/ui/page-loader";

export default function ModelsLoading() {
  return (
    <PageLoader
      label="Loading models…"
      variant="models"
      className="min-h-screen"
    />
  );
}
