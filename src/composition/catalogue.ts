import "server-only";
import { createCatalogueService } from "@/modules/catalogue/public";
import {
  catalogueRepository,
  configuredMarket,
} from "@/modules/catalogue/infrastructure/repository";
export const catalogue = createCatalogueService(
  catalogueRepository,
  configuredMarket,
);
