import { groupEnterpriseEnabled } from "@/composition/group-enterprise";
import { GroupsPanel } from "@/components/groups";

export const metadata = {
  title: "Group appreciation",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <GroupsPanel enabled={groupEnterpriseEnabled()} />;
}
