import { templates } from "@/lib/contracts";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import Editor from "@/components/editor";
import { draftHref, parseDraftScope } from "@/lib/draft-store";
export const metadata = {
  title: "Write a letter",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const scope = parseDraftScope(query.draft);
  const template = templates.find((t) => t === query.template);
  const price = parseDraftScope(query.price);
  const fromRecipient = query.source === "recipient";
  if (!scope) {
    redirect(
      draftHref("/create", randomUUID()) +
        (fromRecipient ? "&source=recipient" : "") +
        (price ? "&price=" + price : "") +
        (template ? "&template=" + template : ""),
    );
  }
  return (
    <Editor
      initialTemplate={template}
      key={scope ?? "default"}
      scope={scope}
      priceId={price}
    />
  );
}
