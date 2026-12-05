/**
 * Standalone Sankey route removed in R1b — content lives on Categories.
 * Kept as a thin wrapper so old imports / smoke scripts still resolve the panel.
 */

import { SankeyPanel } from "@/features/sankey/components/SankeyPanel";

export function SankeyPage() {
  return <SankeyPanel />;
}
