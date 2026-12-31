import { gamificationEnabled } from "@/composition/gamification";
import { Achievements } from "@/components/achievements";

export const metadata = {
  title: "Achievements",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <Achievements enabled={gamificationEnabled()} />;
}
