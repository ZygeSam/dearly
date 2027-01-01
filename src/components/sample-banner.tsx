import { UpperBanner } from "./upper-banner";
import { Gift } from "lucide-react";
export function SampleBanner() {
  return (
    <>
      <UpperBanner />
      <aside className="sample-ad" aria-label="Banner advertisement">
        <Gift size={32} aria-hidden />
        <div>
          <small>ADVERTISEMENT · DEMO</small>
          <strong>Little Parcel</strong>
          <span>Thoughtful gifts for the people you love.</span>
        </div>
      </aside>
    </>
  );
}
