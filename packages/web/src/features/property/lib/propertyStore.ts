import type { PropertyRecord } from "@investment-tracker/core";
import { listBag } from "@/features/sync/bagStore";

const propertyBag = listBag<PropertyRecord>(
  "wealth-os-property-v1",
  "properties",
);

export const loadProperties = propertyBag.load;
export const saveProperties = propertyBag.save;
