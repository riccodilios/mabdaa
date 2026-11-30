import { PageLoader } from "@/components/ui/page-loader";

export default function ChatLoading() {
  return (
    <PageLoader
      label="Loading conversation…"
      variant="chat"
      className="min-h-full"
    />
  );
}
