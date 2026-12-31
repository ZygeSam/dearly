"use client";
import { SampleLetters } from "./sample-letters";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  LockKeyhole,
  PenLine,
  Send,
  Sparkles,
  ChevronDown,
} from "lucide-react";
import { TemplateArt, HeroArt } from "./art";
import { templates, templateInfo } from "@/lib/contracts";
import { useEffect } from "react";
import { track } from "@/lib/client";
export default function Landing() {
  useEffect(() => {
    track("landing_view", {});
  }, []);
  return (
    <main className="landing-motion">
      <section className="container hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="dot" /> THE SEASON OF MEANINGFUL WORDS
          </span>
          <h1>
            Some things
            <br />
            are better{" "}
            <em>
              said
              <br className="desktop-br" /> with love.
            </em>
          </h1>
          <p>
            Two letters to send for free. Choose a surprise, add your words and
            give someone a moment worth saving.
          </p>
          <div className="hero-buttons">
            <Link className="btn btn-primary" href="/create">
              Write a letter <ArrowRight size={19} />
            </Link>
            <a className="btn btn-secondary" href="#experiences">
              Explore experiences
            </a>
          </div>
          <div className="hero-meta">
            <LockKeyhole size={15} /> Private by link <span /> No account needed
          </div>
        </div>
        <HeroArt />
      </section>
      <section className="experiences-section" id="experiences">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">A LETTER, REIMAGINED</span>
              <h2>
                Choose how it <em>feels.</em>
              </h2>
            </div>
            <p>
              Choose your stationery, then try the opening your recipient will
              see.
            </p>
          </div>
          <div className="template-grid">
            {templates.map((t) => (
              <Link
                className="template-card"
                key={t}
                aria-label={"Preview " + templateInfo[t].official}
                href={"/examples?template=" + t}
              >
                <div className="card-art">
                  <TemplateArt
                    template={t}
                    lit={t === "christmas-tree" ? 3 : 0}
                  />
                  <span
                    className={
                      "plan-tag " + (templateInfo[t].premium ? "premium" : "")
                    }
                  >
                    {templateInfo[t].premium ? "Premium" : "Basic"}
                  </span>
                </div>
                <div className="template-card-body">
                  <div>
                    <h3>{templateInfo[t].official}</h3>
                    <p>{templateInfo[t].description}</p>
                  </div>
                  <span className="round-link">
                    <ArrowUpRight size={20} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
          <div className="hero-actions" style={{ marginTop: "2rem" }}>
            <Link
              className="btn btn-secondary"
              href="/reveals?collection=christmas"
            >
              Explore Christmas
            </Link>
            <Link className="btn btn-secondary" href="/reveals">
              See all experiences <ArrowRight size={18} />
            </Link>
            <a className="link-button" href="#sample-letters">
              Read sample letters
            </a>
          </div>
        </div>
      </section>
      <SampleLetters />
      <section className="container how" id="how">
        <div className="section-head">
          <div>
            <span className="eyebrow">MADE TO MEAN SOMETHING</span>
            <h2>Three little steps.</h2>
          </div>
          <p>All the feeling, none of the fuss.</p>
        </div>
        <div className="how-grid">
          {[
            {
              Icon: PenLine,
              title: "Write from the heart",
              body: "Pick a template and put your feelings into words.",
            },
            {
              Icon: Sparkles,
              title: "Make it a moment",
              body: "Preview their surprise before you send anything.",
            },
            {
              Icon: Send,
              title: "Send a little joy",
              body: "Share your private link, wherever they are.",
            },
          ].map(({ Icon, title, body }) => (
            <div className="how-item" key={title}>
              <div className="how-icon">
                <Icon size={24} />
              </div>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="container closing">
        <div>
          <span className="eyebrow">IT DOESN’T HAVE TO BE PERFECT</span>
          <h2>
            Just make it <em>theirs.</em>
          </h2>
          <p>Someone in your life would love to hear from you.</p>
        </div>
        <Link className="btn btn-cream" href="/create">
          Write your first letter <ArrowRight size={20} />
        </Link>
      </section>
      <section className="container faq">
        <h2>Good to know.</h2>
        {[
          [
            "Do they need an account?",
            "No. Anyone with the private link can open the letter, without signing up or installing anything.",
          ],
          [
            "Will the letter be public?",
            "No public gallery or search listing. Anyone you share the link with, or anyone it is forwarded to, can read it. You can revoke it from your creator session.",
          ],
          [
            "Can I try a premium reveal?",
            "Yes. Preview every opening for free. Premium stationery and paid reveals have separate costs.",
          ],
          [
            "How do I start a letter?",
            "Choose an experience, add both names and write your message. Preview the cover and opening before publishing, then copy the private link.",
          ],
          [
            "Can I send a letter on WhatsApp?",
            "Yes. Share the private link in a chat. If your device supports sharing files, you can also share the cover. Only send the link to people you trust.",
          ],
          [
            "What happens when a link expires?",
            "A guest link lasts three days. Once it expires, the reader cannot reopen the online letter. A copy saved beforehand stays on their device.",
          ],
          [
            "How do credits work?",
            "A basic letter costs 10 credits once your allowance runs out. Some interactive experiences cost 15 or 20. Check the preview for the total and any extras before publishing.",
          ],
          [
            "Can several people sign one letter?",
            "A group organiser shares a contribution link, reviews the notes and publishes the approved messages together. Use the recipient link to deliver the finished letter.",
          ],
          [
            "Can I skip the animation?",
            "Choose Read now to go straight to the letter. Turn on reduced motion in your device settings for gentler transitions.",
          ],
          [
            "Can I keep my letter?",
            "Use Download letter for plain text or Save offline experience for a folding card. Open the saved HTML file in a browser. The GIF option shares just the artwork and your caption.",
          ],
          [
            "Can I take back a downloaded copy?",
            "Revoking a link stops future online visits. Copies, screenshots and GIFs already saved by someone else remain on their device.",
          ],
          [
            "What if I want to remove my letter?",
            "Use the Delete letter action on your sharing screen, from the same browser. Removing the letter revokes its link.",
          ],
          [
            "What is the difference between a stationery design and a reveal?",
            "Stationery sets the look and paper of your letter, while the reveal (such as Royal Dispatch, Message in a Bottle, or Grand Theatre) controls the interactive opening sequence. You can preview all 66 reveals as a guest or member.",
          ],
          [
            "Can I save or share the book/card animation as a GIF?",
            "Yes. On an opened letter, choose Save offline experience for a self-contained folding book/card HTML file, or use Make a shareable GIF to generate an animated opening card you can save to your phone, send on WhatsApp, or caption as a meme.",
          ],
          [
            "Do I need an account to write or save my letters?",
            "You can write and send guest letters without signing up. Creating a free verified account unlocks My letters, cross-device access, private replies, points, and group appreciation.",
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <ChevronDown size={19} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
    </main>
  );
}
