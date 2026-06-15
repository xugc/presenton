import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import EmbedTemplateContent from "./components/EmbedTemplateContent";

export const dynamic = "force-dynamic";

export default function EmbedPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-10 h-10 animate-spin text-blue-500" />
        </div>
      }
    >
      <EmbedTemplateContent />
    </Suspense>
  );
}
