import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShoppingWorkspace } from "@/components/shopping-workspace";
import { compareListingClaims } from "@/lib/listing-comparison.functions";
export const Route = createFileRoute("/workspace")({ component: WorkspaceRoute });
function WorkspaceRoute() {
  const compare = useServerFn(compareListingClaims);
  return (
    <ShoppingWorkspace
      compareClaims={(listings, target) => compare({ data: { listings, target } })}
    />
  );
}
