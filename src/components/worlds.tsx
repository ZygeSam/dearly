import { useState } from "react";
import type { PublicLetter } from "@/lib/contracts";
import { Landscape, worlds } from "./landscape";
import s from "./worlds.module.css";
export function Journey({
  letter,
  finish,
  skip,
}: {
  letter: PublicLetter;
  finish: (memento: string) => void;
  skip: () => void;
}) {
  const [step, set] = useState(0),
    [chosen, choose] = useState(0),
    [seen, visit] = useState<number[]>([]);
  const key = letter.revealKey!,
    rose = key === worlds[0],
    train = key === worlds[1];
  const to = letter.recipientDisplayName,
    from = letter.senderDisplayName;
  const flowers = ["First light", "A quiet evening", "A new beginning"];
  const exhibits = ["The warm cup", "The photograph", "The note"];
  const stories = [
    "Somebody noticed the cold and put the kettle on before anyone asked.",
    "Someone stepped behind the camera so a whole family could be in the picture.",
    "A few handwritten words travelled further than their writer ever knew.",
  ];
  function inspect(i: number) {
    choose(i);
    if (!seen.includes(i)) visit([...seen, i]);
    set(1);
  }
  const caption = rose
    ? [
        "A key turns in the garden wall. The path beyond was planted for " +
          to +
          ".",
        "Three roses caught the last of the sun. Choose one to press inside the cover.",
        flowers[chosen] +
          " is tucked between the pages. " +
          from +
          " left the rest in writing.",
      ][step]
    : train
      ? [
          "One ticket to the North Pole, reserved for " + to + ".",
          "The last lights of town slip past. Pull the cord at the little station in the snow.",
          "Under the station lamp, a parcel bears the handwriting of " +
            from +
            ".",
        ][step]
      : step === 2
        ? "The last exhibit is yours, " + to + ". A letter from " + from + "."
        : seen.length
          ? stories[chosen]
          : "A private viewing for " +
            to +
            ". Explore three small things that made a difference.";
  return (
    <section className={s.world}>
      <h2>
        {rose
          ? "A Thousand Roses"
          : train
            ? "North Pole Express"
            : "The Museum of Kindness"}
      </h2>
      <div className={s.frame}>
        <Landscape kind={key} step={step} chosen={chosen} />
        {((rose && step === 1) || (!rose && !train && step !== 2)) &&
          (rose ? flowers : exhibits).map((label, i) => (
            <button
              key={label}
              tabIndex={-1}
              aria-label={"Inspect " + label}
              className={s.spot}
              style={{
                left: (rose ? 33 + 17 * i : 20 + 30 * i) + "%",
                top: (rose ? 54 + (i % 2) * 7 : 46) + "%",
              }}
              onClick={() => inspect(i)}
            />
          ))}
        {train && step < 2 && (
          <div className={s.ticket}>
            <b>NP &nbsp; / &nbsp; 25 DEC</b>
            <span>{to}</span>
            <strong>{step ? "PUNCHED" : "FIRST CLASS"}</strong>
          </div>
        )}
      </div>
      <p role="status">{caption}</p>
      {step === 2 ? (
        <button
          className="btn btn-primary"
          onClick={() =>
            finish(
              rose
                ? flowers[chosen]
                : train
                  ? "North Pole Express"
                  : "Exhibit IV / For you",
            )
          }
        >
          {rose
            ? "Lift the rosebound letter"
            : train
              ? "Collect the parcel"
              : "Unveil the last exhibit"}
        </button>
      ) : train ? (
        <button className="btn btn-primary" onClick={() => set(step + 1)}>
          {step ? "Pull the stop cord" : "Punch my ticket"}
        </button>
      ) : rose && !step ? (
        <button className="btn btn-primary" onClick={() => set(1)}>
          Unlock the garden
        </button>
      ) : (
        <div className={s.actions}>
          {(rose ? flowers : exhibits).map((name, i) => (
            <button
              key={name}
              aria-pressed={
                rose ? seen.length > 0 && i === chosen : seen.includes(i)
              }
              onClick={() => inspect(i)}
            >
              {name}
            </button>
          ))}
          <button
            className="btn btn-primary"
            disabled={rose ? !seen.length : seen.length < 3}
            onClick={() => set(2)}
          >
            {rose ? "Press this rose" : "Continue (" + seen.length + "/3)"}
          </button>
        </div>
      )}
      <button className="link-button" onClick={skip}>
        Read now &mdash; skip the reveal
      </button>
    </section>
  );
}
