import { Navigate } from "react-router-dom";

/** Big purchase simulator lives on Cashflow → Forecast. */
export function BigPurchasePage() {
  return <Navigate to="/cashflow/forecast#big-purchase" replace />;
}
