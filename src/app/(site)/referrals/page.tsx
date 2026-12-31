import { referralsEnabled } from "@/composition/referrals";
import { ReferralsCentre } from "@/components/referrals";

export const metadata = {
  title: "Ambassador centre",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ReferralsCentre enabled={referralsEnabled()} />;
}
