import "server-only";
import { addonsRepository } from "@/modules/addons/infrastructure/repository";

export function addonsEnabled() {
  return process.env.ADDONS_ENABLED === "true";
}

export const addons = addonsRepository;
