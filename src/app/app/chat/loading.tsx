import { PageLoader } from "@/components/ui/page-loader";

export default function ChatLoading() {
  return (
    <PageLoader
      label="Preparing a fresh session…"
      state="listening"
      className="min-h-full"
    />
  );
}
