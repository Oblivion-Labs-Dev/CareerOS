import { Suspense } from "react";
import { JapanPlaybookView } from "@/components/japan/japan-playbook-view";
import { WorkspaceLoading } from "@/components/ui/workspace-loading";

export const metadata = { title: "Japan Playbook · CareerOS" };

export default function JapanPlaybookPage() {
  return (
    <Suspense fallback={<WorkspaceLoading label="Loading Japan Playbook…" shape="grid" rows={6} />}>
      <JapanPlaybookView />
    </Suspense>
  );
}
