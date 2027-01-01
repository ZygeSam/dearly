import { RevealArt } from "./reveal-art";
import { revealDirectionByKey } from "@/modules/reveals/public";
const actions: Record<string, string> = {
  "royal-dispatch": "Receive the dispatch",
  "crown-ceremony": "Lift the crown",
  "palace-gates": "Open the gates",
  "royal-invitation": "Break the insignia",
  "empty-throne": "Illuminate the throne",
  "kings-scribe": "Sign the parchment",
  "golden-decree": "Turn the medallion",
  "red-carpet": "Roll out the carpet",
  "rose-petal-reveal": "Let the rose bloom",
  "music-box": "Release the music note",
  "handwritten-confession": "Trace the signature",
  "across-the-distance": "Send the paper plane",
  "written-in-the-stars": "Light the constellation",
  "window-message": "Reveal the heart",
  "butterfly-transformation": "Unfold the wings",
  "enchanted-mirror": "Illuminate the mirror",
  "firefly-messenger": "Release the firefly",
  "special-delivery": "Lift the package lid",
  "another-galaxy": "Spin the rings",
  "midnight-express": "Bring the train closer",
  "sky-letter": "Launch the plane",
  "the-lighthouse": "Light the beacon",
  "moment-in-time": "Turn the clock",
  "piece-by-piece": "Fit the last piece",
  "guess-who": "Lift the mask",
  "shattered-reality": "Scatter the shards",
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
  "impossible-gift-box": "Lift the lid",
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
