import { Heart, Snowflake, Sparkles, Star } from "lucide-react";
import type { Template } from "@/lib/contracts";
export function TemplateArt({
  template,
  lit = 0,
  opened = false,
}: {
  template: Template;
  lit?: number;
  opened?: boolean;
}) {
  if (template === "wax-seal")
    return (
      <div
        aria-hidden="true"
        className={"art art-wax " + (opened ? "art-open" : "")}
      >
        <div className="art-orbit orbit-one" />
        <div className="art-orbit orbit-two" />
        <span className="art-star star-a">✦</span>
        <span className="art-star star-b">✧</span>
        <span className="art-star star-c">✧</span>
        <div className="envelope">
          <div className="envelope-paper">
            <small>FOR YOU, ALWAYS</small>
            <span>With love,</span>
            <i />
            <i />
            <i />
          </div>
          <div className="envelope-body" />
          <div className="envelope-flap" />
          <div className="envelope-seal">
            <Heart size={28} strokeWidth={1.7} />
          </div>
        </div>
        <span className="art-caption">press the wax seal — a little something from the heart</span>
      </div>
    );
  if (template === "frosted-window")
    return (
      <div
        aria-hidden="true"
        className={"art art-frost " + (opened ? "art-open" : "")}
      >
        <span className="art-star star-a">✦</span>
        <span className="art-star star-b">✧</span>
        <div className="window">
          <div className="window-sky" />
          <div className="window-moon" />
          <div className="window-hill h1" />
          <div className="window-hill h2" />
          <div className="window-cross" />
          <div
            className="window-frost"
            style={{ opacity: Math.max(0.06, 1 - lit * 0.24) }}
          >
            <Snowflake size={38} />
            <Snowflake size={24} />
            <Snowflake size={30} />
          </div>
        </div>
        <span className="art-caption">warm wishes on a winter night</span>
      </div>
    );
  return (
    <div
      aria-hidden="true"
      className={"art art-tree " + (opened ? "art-open" : "")}
    >
      <span className="art-star star-a">✦</span>
      <span className="art-star star-b">✧</span>
      <span className="art-star star-c">✧</span>
      <div className="tree">
        <Star
          className={lit >= 3 ? "tree-star glow" : "tree-star"}
          fill="currentColor"
          size={37}
        />
        <div className="tree-level l1" />
        <div className="tree-level l2" />
        <div className="tree-level l3" />
        <div className="tree-trunk" />
        {Array.from({ length: 9 }, (_, i) => (
          <span
            key={i}
            className={
              "tree-light " + (lit >= Math.ceil((i + 1) / 3) ? "lit" : "")
            }
            style={{
              left: [49, 36, 64, 25, 51, 74, 17, 43, 83][i] + "%",
              top: [27, 43, 44, 61, 58, 62, 78, 77, 79][i] + "%",
            }}
          />
        ))}
        <div className="tree-base" />
      </div>
      <span className="art-caption">every memory makes a little light</span>
    </div>
  );
}
export function HeroArt() {
  return (
    <div className="hero-visual">
      <div className="hero-frame">
        <div className="hero-art-top">
          <span>
            <Sparkles size={15} /> Something special awaits
          </span>
          <span className="hero-art-date">DEC • 25</span>
        </div>
        <TemplateArt template="wax-seal" />
        <div className="hero-art-bottom">
          <span>
            <span className="tiny-heart">♡</span> Delivered with love
          </span>
          <span>01 — 03</span>
        </div>
      </div>
      <div className="hero-note">
        <Heart size={14} fill="currentColor" />
        <div>
          More than a message.<strong>A moment to remember.</strong>
        </div>
      </div>
    </div>
  );
}
