"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Feather } from "lucide-react";
import styles from "./sample-letters.module.css";

const letters = [
  [
    "Love",
    "Tomi",
    "I found your list of things to fix in the house. Halfway down, between the kitchen tap and the loose hinge, you wrote “get Ada a desk by the window.”",
    "I’d only mentioned it once. This morning I sat there with my tea and watched the rain come in sideways. I love the way you make room for me, even on a scrap of paper.",
    "All my love,",
    "Ada",
  ],
  [
    "Romance",
    "Leila",
    "A confession. I knew a shorter way back to your car.",
    "You were halfway through telling me why every good film needs a train station, and I wanted another ten minutes with you. Would you let me take you out on Friday? This time we can walk the long way on purpose.",
    "Still smiling,",
    "Daniel",
  ],
  [
    "Family",
    "Mum",
    "I finally got the stew right. At least I thought I had, until my little boy took one bite and said, “Almost like Grandma’s.”",
    "I used to roll my eyes when you made me stand beside you and watch the onions. Today I pulled up a stool for him. I hope you’re ready for two assistants on Sunday.",
    "Your daughter,",
    "Kemi",
  ],
  [
    "Kindness",
    "Mr Okafor",
    "You probably don’t remember the morning you held the bus for a boy running with one shoe in his hand.",
    "That boy was me. It was my first day at a new school, and you waited while I tied my laces. Then you told everyone the traffic was your fault. Thank you for saving me a seat and a little dignity.",
    "With a grateful smile,",
    "Emeka",
  ],
  [
    "Gratefulness",
    "Aunty Rose",
    "The last line of my thesis is an acknowledgement of you. One line seemed a bit small for three years of Thursdays.",
    "Every week you picked up the girls, fed them and brought them home in their pyjamas so I could write. I passed my defence yesterday. Please keep next Thursday free. Dinner is on me.",
    "With thanks,",
    "Nadia",
  ],
  [
    "Christmas",
    "Grandad",
    "We put your crooked star on the tree last night. Dad tried to straighten it and all six of us shouted at once.",
    "We’ll miss you at breakfast this Christmas. I’ve wrapped a slice of fruitcake for you, and when we call, please play the piano loud enough for us to sing along from here.",
    "Merry Christmas,",
    "Ellie",
  ],
  [
    "Birthday",
    "Zainab",
    "Happy thirty! I checked the list we made at sixteen. We still haven’t learned to skate or opened our seaside bookshop.",
    "But you did become the person I can call at 2 a.m., and you still make me laugh so hard I have to put the phone down. I’ve booked us a skating lesson for Saturday. Bring knee pads.",
    "Your oldest partner in crime,",
    "Bisi",
  ],
  [
    "Wedding anniversary",
    "Sam",
    "Ten years ago, the power went out just as we stepped onto the dance floor. You started humming so we could finish our first dance.",
    "I can barely remember the song now, but I remember your cheek against mine and how slowly we turned. Tonight, after the children are asleep, meet me in the kitchen. I’ll hum this time.",
    "Happy anniversary,",
    "Jo",
  ],
  [
    "Vow renewal",
    "Amara",
    "The first time I made these vows, I promised to follow you anywhere. I had two suitcases and very little idea what I was saying.",
    "Today I know what it takes to pack up a home, start again and find our feet in a new place. I promise to ask what you want before I draw the map, to carry my share, and to keep choosing you wherever we land.",
    "I do, again,",
    "Chidi",
  ],
] as const;

export function SampleLetters() {
  const rail = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  function move(step: number) {
    const el = rail.current;
    if (!el) return;
    const gap =
      el.children[1].getBoundingClientRect().left -
      el.children[0].getBoundingClientRect().left;
    el.scrollTo({
      left:
        step > 0 && el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
          ? 0
          : step < 0 && el.scrollLeft < 2
            ? el.scrollWidth
            : el.scrollLeft + step * gap,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <section
      className={"container " + styles.section}
      id="sample-letters"
      aria-labelledby="sample-title"
    >
      <div className="section-head">
        <div>
          <span className="eyebrow">SAMPLE LETTERS</span>
          <h2 id="sample-title">
            A few ways to <em>say it.</em>
          </h2>
        </div>
        <p>
          Open a letter for inspiration. These nine fictional letters were
          written for Dearly.
        </p>
      </div>
      <div className={styles.controls}>
        <button aria-label="Previous sample letter" onClick={() => move(-1)}>
          &larr;
        </button>
        <span aria-live="polite">
          {index + 1} / {letters.length}
        </span>
        <button aria-label="Next sample letter" onClick={() => move(1)}>
          &rarr;
        </button>
      </div>
      <div
        className={styles.grid}
        ref={rail}
        aria-label="Sample letters"
        role="region"
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(
            Math.max(
              0,
              Math.min(
                letters.length - 1,
                Math.round(
                  el.scrollLeft /
                    (el.children[1].getBoundingClientRect().left -
                      el.children[0].getBoundingClientRect().left),
                ),
              ),
            ),
          );
        }}
      >
        {letters.map(([occasion, to, first, rest, closing, from]) => (
          <details name="samples" key={occasion} className={styles.card}>
            <summary>
              <span className={styles.tag}>
                <Feather size={15} aria-hidden />
                {occasion}
              </span>
              <span className={styles.to}>Dear {to},</span>
              <span className={styles.first}>{first}</span>
              <span className={styles.more}>
                Read {from}’s letter <ChevronDown size={17} aria-hidden />
              </span>
              <span className={styles.less}>
                Fold letter <ChevronDown size={17} aria-hidden />
              </span>
            </summary>
            <p>{rest}</p>
            <p className={styles.signature}>
              {closing}
              <br />
              {from}
            </p>
          </details>
        ))}
      </div>
      <Link className="btn btn-primary" href="/create?new=1">
        Write your own letter
      </Link>
    </section>
  );
}
