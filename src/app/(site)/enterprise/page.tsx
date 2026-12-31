import { groupEnterpriseEnabled } from "@/composition/group-enterprise";
import { EnterprisePanel } from "@/components/enterprise";

export const metadata = {
  title: "Enterprise campaigns",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <EnterprisePanel enabled={groupEnterpriseEnabled()} />;
}
