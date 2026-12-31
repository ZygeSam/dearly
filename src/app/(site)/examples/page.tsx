import { Reveal } from "@/components/reveal";
import {
  sampleLetter,
  templates,
  templateInfo,
  type Template,
} from "@/lib/contracts";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
export const metadata = { title: "Explore experiences" };
export default async function Examples({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const { template } = await searchParams;
  const t = templates.includes(template as Template)
    ? (template as Template)
    : "wax-seal";
  return (
    <main className="container example-page">
      <div className="flow-top">
        <Link href="/reveals" className="back-link">
          <ArrowLeft size={17} /> All experiences
        </Link>
        <span className="eyebrow">SAMPLE LETTER</span>
      </div>
      <div className="example-tabs">
        {templates.map((x) => (
          <Link
            className={x === t ? "active" : ""}
            href={"/examples?template=" + x}
            key={x}
          >
            {templateInfo[x].official}
          </Link>
        ))}
      </div>
      <Reveal key={t} letter={{ ...sampleLetter, template: t }} preview />
      <div className="example-bottom" style={{ flexWrap: "wrap", gap: 12 }}>
        <Link className="btn btn-secondary" href="/reveals">
          Explore more reveals
        </Link>
        <Link href={"/create?new=1&template=" + t} className="btn btn-primary">
          Write your own letter <ArrowRight size={19} />
        </Link>
      </div>
    </main>
  );
}
