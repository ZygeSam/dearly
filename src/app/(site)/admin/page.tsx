import { accounts } from "@/composition/identity";
export const dynamic = "force-dynamic";
import Admin from "@/components/admin";
export const metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Admin googleEnabled={accounts.googleEnabled()} />;
}
