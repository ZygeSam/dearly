"use client";
import {
  CollaborationAllowance,
  type Allowance,
} from "./collaboration-allowance";
import ui from "./member-space.module.css";
import { Building2 } from "lucide-react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { errorMessage, request } from "@/lib/client";
import type {
  EnterpriseCampaignSummary,
  OrganisationSummary,
} from "@/modules/group-enterprise/public";

export function EnterprisePanel({ enabled }: { enabled: boolean }) {
  const [orgs, setOrgs] = useState<OrganisationSummary[]>([]);
  const [selectedOrg, setSelectedOrg] = useState<string>("");
  const [campaigns, setCampaigns] = useState<EnterpriseCampaignSummary[]>([]);
  const [orgName, setOrgName] = useState("");
  const [orgSlug, setOrgSlug] = useState("");
  const [brandColor, setBrandColor] = useState("#15483b");
  const [campTitle, setCampTitle] = useState("");
  const [senderName, setSenderName] = useState("");
  const [importText, setImportText] = useState("");
  const [importCampId, setImportCampId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [allowance, setAllowance] = useState<Allowance>();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    request<{ allowance?: Allowance; items: OrganisationSummary[] }>(
      "/api/enterprise",
      "GET",
    )
      .then((res) => {
        if (!active) return;
        setAllowance(res.allowance);
        setOrgs(res.items);
        if (res.items.length > 0 && !selectedOrg) {
          setSelectedOrg(res.items[0].id);
        }
        setError("");
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [enabled, tick, selectedOrg]);

  useEffect(() => {
    if (!enabled || !selectedOrg) return;
    let active = true;
    request<{ items: EnterpriseCampaignSummary[] }>(
      `/api/enterprise?orgId=${encodeURIComponent(selectedOrg)}`,
      "GET",
    )
      .then((res) => {
        if (active) setCampaigns(res.items);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [enabled, selectedOrg, tick]);

  if (!enabled) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-2xl font-semibold">Enterprise campaigns</h1>
        <p className="mt-3 text-sm opacity-80">
          Enterprise campaigns are currently disabled in this environment.
        </p>
        <Link href="/dashboard" className="mt-6 inline-block underline">
          Back to My letters
        </Link>
      </main>
    );
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setTick((t) => t + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={ui.desk} data-space="enterprise">
      <header>
        <Building2 aria-hidden />
        <Link href="/dashboard">My letters</Link>
        <h1>Enterprise campaigns</h1>
        <p>
          Thank a whole team by name. Choose your organisation, write a campaign
          and review your recipient list before launch.
        </p>
        <div className={ui.steps}>
          <span>1 . Organisation</span>
          <span>2 . Campaign</span>
          <span>3 . Recipients</span>
          <span>4 . Launch</span>
        </div>
        <CollaborationAllowance value={allowance} kind="enterprise" />
      </header>

      {error && (
        <p role="alert" className="rounded border border-red-300 p-3 text-sm">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded border p-3 text-sm">
          {notice}
        </p>
      )}

      <section className="rounded-lg border p-6 space-y-3">
        <h2 className="text-lg font-medium">Create organisation</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>
            Organisation name
            <input
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Organisation name"
              className="rounded border px-3 py-2 text-sm"
            />
          </label>
          <label>
            Unique web name
            <input
              value={orgSlug}
              onChange={(e) => setOrgSlug(e.target.value)}
              placeholder="slug (e.g. acme-team)"
              className="rounded border px-3 py-2 text-sm"
            />
          </label>
          <label>
            Brand colour
            <input
              type="color"
              aria-label="Brand colour"
              value={brandColor}
              onChange={(e) => setBrandColor(e.target.value)}
              className="h-10 w-full rounded border px-2"
            />
          </label>
        </div>
        <button
          type="button"
          disabled={busy || !orgName.trim() || !orgSlug.trim()}
          onClick={() =>
            run(async () => {
              const res = await request<{ id: string }>(
                "/api/enterprise",
                "POST",
                {
                  action: "org_create",
                  name: orgName.trim(),
                  slug: orgSlug.trim().toLowerCase(),
                  brandColor,
                },
              );
              setCampaigns([]);
              setImportCampId("");
              setImportText("");
              setSelectedOrg(res.id);
              setOrgName("");
              setOrgSlug("");
              setNotice("Organisation created.");
            })
          }
          className="rounded border px-4 py-2 text-sm font-medium"
        >
          Create organisation
        </button>
      </section>

      {orgs.length > 0 && (
        <section className="rounded-lg border p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-medium">Active organisation</h2>
            <select
              aria-label="Active organisation"
              value={selectedOrg}
              onChange={(e) => {
                setCampaigns([]);
                setImportCampId("");
                setImportText("");
                setSelectedOrg(e.target.value);
              }}
              className="rounded border px-3 py-1.5 text-sm"
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.role})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Campaign title
              <input
                value={campTitle}
                onChange={(e) => setCampTitle(e.target.value)}
                placeholder="Campaign title"
                className="rounded border px-3 py-2 text-sm"
              />
            </label>
            <label>
              From
              <input
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Sender display name"
                className="rounded border px-3 py-2 text-sm"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy || !campTitle.trim() || !senderName.trim()}
            onClick={() =>
              run(async () => {
                const res = await request<{ id: string }>(
                  "/api/enterprise",
                  "POST",
                  {
                    action: "campaign_create",
                    orgId: selectedOrg,
                    title: campTitle.trim(),
                    senderName: senderName.trim(),
                  },
                );
                setImportText("");
                setImportCampId(res.id);
                setCampTitle("");
                setSenderName("");
                setNotice("Campaign created.");
                requestAnimationFrame(() =>
                  document.getElementById("campaign-rows")?.focus(),
                );
              })
            }
            className="rounded border px-4 py-2 text-sm"
          >
            Create campaign
          </button>

          <div className="space-y-2 pt-2">
            <h3 className="text-base font-medium">Campaigns</h3>
            {campaigns.length === 0 ? (
              <p className="text-sm opacity-75">No campaigns yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {campaigns.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-b-0"
                  >
                    <span>
                      <strong>{c.title}</strong> ({c.status}) · {c.total} total
                      ({c.queued} queued, {c.sent} sent, {c.opened} opened,{" "}
                      {c.suppressed} suppressed)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={c.status !== "draft"}
                        onClick={() => {
                          if (importCampId !== c.id) setImportText("");
                          setImportCampId(c.id);
                          requestAnimationFrame(() =>
                            document.getElementById("campaign-rows")?.focus(),
                          );
                        }}
                        className="rounded border px-2 py-1 text-xs"
                      >
                        Import recipients
                      </button>
                      {c.status === "draft" && c.queued > 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await request("/api/enterprise", "POST", {
                                action: "campaign_launch",
                                campaignId: c.id,
                              });
                              setImportCampId("");
                              setImportText("");
                              setNotice("Campaign launched.");
                            })
                          }
                          className="rounded border px-2 py-1 text-xs"
                        >
                          Launch
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {importCampId && (
            <div className="space-y-2 border-t pt-4">
              <h3 className="text-base font-medium">
                {campaigns.find((c) => c.id === importCampId)?.title} / Bulk
                import recipients (Name, Email, Optional note)
              </h3>
              <p>
                One person per line. Check each address and note before
                importing.
              </p>
              <textarea
                id="campaign-rows"
                aria-label="Recipient rows"
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={
                  "Ada Lovelace, ada@example.org, Thank you for your leadership"
                }
                className="w-full rounded border px-3 py-2 text-sm font-mono"
              />
              <button
                type="button"
                disabled={busy || !importText.trim()}
                onClick={() =>
                  run(async () => {
                    const res = await request<{
                      inserted: number;
                      suppressed: number;
                      skipped: number;
                    }>("/api/enterprise", "POST", {
                      action: "campaign_import",
                      orgId: selectedOrg,
                      campaignId: importCampId,
                      rawLines: importText,
                    });
                    setImportText("");
                    setNotice(
                      `Imported: ${res.inserted}, Suppressed: ${res.suppressed}, Skipped: ${res.skipped}.`,
                    );
                  })
                }
                className="rounded border px-4 py-2 text-sm"
              >
                Import CSV lines
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
