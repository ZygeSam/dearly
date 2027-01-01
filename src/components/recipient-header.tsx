import { Brand } from "@/components/brand";
export function RecipientHeader({ write }: { write: boolean }) {
  return (
    <header className="recipient-brand">
      <Brand linked={false} />
      {write && (
        <a
          className="btn btn-primary reader-write"
          href="/create?new=1&source=recipient"
          target="_blank"
          rel="noopener noreferrer"
        >
          Write a letter <span aria-hidden="true">&#8599;</span>
        </a>
      )}
    </header>
  );
}
