import Link from "next/link";
import { SampleBanner } from "@/components/sample-banner";
export default function NotFound() {
  return (
    <>
      <main className="container state-box narrow">
        <h1>Nothing here just yet.</h1>
        <p>The page you’re looking for might have moved.</p>
        <Link href="/" className="btn btn-primary">
          Back home
        </Link>
      </main>
      <SampleBanner />
    </>
  );
}
