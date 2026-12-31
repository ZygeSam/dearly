"use client";
import { SampleBanner } from "@/components/sample-banner";
export default function PageError({ reset }: { reset: () => void }) {
  return (
    <>
      <main className="container py-16">
        <section className="mx-auto max-w-xl space-y-5" role="alert">
          <h1 className="text-3xl">We couldn?t load this page</h1>
          <p>
            Try loading the page again. If you just made a payment, check your
            order history before paying again.
          </p>
          <button className="btn btn-primary" onClick={reset}>
            Try again
          </button>{" "}
          <a href="/dashboard#orders" className="link-button">
            Order history
          </a>
        </section>
      </main>
      <SampleBanner />
    </>
  );
}
