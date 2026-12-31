import { RevealArt } from "./reveal-art";
import { revealDirectionByKey } from "@/modules/reveals/public";
const actions: Record<string, string> = {
  "royal-dispatch": "Receive the dispatch",
  "crown-ceremony": "Lift the crown",
  "palace-gates": "Open the gates",
  "message-in-a-bottle": "Uncork the bottle",
  "grand-theatre": "Raise the curtain",
  "enchanted-book": "Turn the page",
  "break-the-seal": "Break the seal",
  "snow-globe": "Wake the snow",
  "wipe-to-discover": "Clear the frost",
  "hidden-treasure": "Unlock the treasure",
  "the-portal": "Step through",
  "unexpected-call": "Answer the call",
  "the-typewriter": "Press a key",
  "bubble-pop": "Pop the bubble",
  "secret-map": "Follow the trail",
  "precious-gift": "Unwrap the gift",
  "impossible-gift-box": "Untie the ribbon",
};
export function openingAction(key: string) {
  return (
    actions[key] ??
    {
      royal: "Open the invitation",
      romantic: "Open the keepsake",
      magical: "Reveal the magic",
      cinematic: "Begin the scene",
      playful: "Open the surprise",
    }[revealDirectionByKey[key]] ??
    "Open your letter"
  );
}
export function RevealStage({
  revealKey,
  stage,
  accent,
}: {
  revealKey: string;
  stage: number;
  accent?: string;
}) {
  return <RevealArt revealKey={revealKey} lit={stage} accent={accent} />;
}
