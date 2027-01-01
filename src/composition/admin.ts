import "server-only";
export {
  requireAdmin,
  adminPassword,
  operations,
  adminOperations,
} from "@/modules/administration/infrastructure/admin";

export {
  identifiedReport,
  consoleRows,
  consoleCall,
  memberAccess,
} from "@/modules/administration/infrastructure/console";

export {infrastructureReport,supportCall} from "@/modules/administration/infrastructure/console";
