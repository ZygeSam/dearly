import Link from "next/link";
import { ArrowRight, LockKeyhole } from "lucide-react";

export function AccountPrompt({
  title = "Keep your letters close.",
  description = "Create a free account to save your letters, manage private links and access your archive from any device.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <section className="account-prompt">
      <LockKeyhole size={22} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{description}</p>
      <Link href="/account?intent=signup" className="btn btn-primary">
        Create account <ArrowRight size={16} />
      </Link>
      <Link href="/account?intent=signin" className="link-button">
        Already registered? Sign in
      </Link>
    </section>
  );
}
