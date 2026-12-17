import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShoppingWorkspace } from "@/components/shopping-workspace";
import { McpCatalogExport } from "@/components/mcp-catalog-export";
import { compareListingClaims } from "@/lib/listing-comparison.functions";
export const Route = createFileRoute("/workspace")({ component: WorkspaceRoute });
function WorkspaceRoute() {
  const compare = useServerFn(compareListingClaims);
  return (
    <ShoppingWorkspace
      renderSelection={(entries) => <McpCatalogExport entries={entries} />}
      compareClaims={(listings, target) => compare({ data: { listings, target } })}
    />
  );
}
