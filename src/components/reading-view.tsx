import type { CSSProperties } from "react";
import s from "./stationery.module.css";
import { coverStyle } from "./keepsake-file";
import { Heart } from "lucide-react";
import type { PublicLetter } from "@/lib/contracts";
import { occasionNames } from "@/lib/contracts";
export function ReadingView({
  letter,
  body,
  first = true,
  last = true,
}: {
  letter: PublicLetter;
  body?: React.ReactNode;
  first?: boolean;
  last?: boolean;
}) {
  const art = coverStyle(letter);
  return (
    <article
      className={"reading-paper " + s.sheet}
      style={
        {
          "--stock": art.paper,
          "--inkTone": art.ink,
          "--edge": art.color,
          backgroundColor: art.paper,
        } as CSSProperties
      }
      data-paper={letter.revealConfig?.paperStyle}
    >
      {first && (
        <>
          <div
            className={s.band}
            aria-hidden
            style={{
              backgroundImage: "url(" + art.image + ")",
              backgroundPosition: "50% " + art.focus + "%",
            }}
          />
          <div className="letter-kicker">
            <Heart size={16} /> A LETTER FOR YOU <span />
          </div>
          <p className="letter-occasion">{occasionNames[letter.occasion]}</p>
          {letter.revealConfig?.greeting && (
            <p>{letter.revealConfig.greeting}</p>
          )}
          <h2>Dear {letter.recipientDisplayName},</h2>
        </>
      )}
      {body ?? <p className="letter-message">{letter.message}</p>}
      {last && (
        <>
          <div className="letter-signoff">
            <span>{letter.signoff || "With warmth,"}</span>
            <strong>{letter.senderDisplayName}</strong>
          </div>
          <div className="letter-rule" />
          <p className="letter-foot">A little more love in the world.</p>
        </>
      )}
    </article>
  );
}
