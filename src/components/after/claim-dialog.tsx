"use client";

import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { callApi } from "./api";

const ERRORS = new Set(["bad_code", "rate_limited", "invalid"]);

/** "Bạn là người nhận nuôi bé?": adoption code + first name + consent. */
export function ClaimDialog({ petCode, petName, enabled }: { petCode: string; petName: string; enabled: boolean }) {
  const t = useTranslations("after");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <KeyRound aria-hidden="true" />
        {t("claim.open")}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("claim.title", { name: petName })} closeLabel={t("lightbox.close")}>
        {!enabled ? (
          <p role="status">{t("unavailable")}</p>
        ) : (
          <form
            className="space-y-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              setBusy(true);
              setError("");
              const res = await callApi("/api/after/claim", "POST", {
                petCode,
                code: String(data.get("code") ?? ""),
                firstName: String(data.get("firstName") ?? ""),
                consent: data.get("consent") === "on",
                website: String(data.get("website") ?? ""),
              });
              setBusy(false);
              if (res.ok) {
                setOpen(false);
                router.refresh();
              } else if (res.error === "disabled") setError(t("unavailable"));
              else setError(t(`claim.errors.${ERRORS.has(res.error) ? res.error : "generic"}`));
            }}
          >
            <p>{t("claim.intro")}</p>
            <label className="block space-y-1">
              <span className="font-bold">{t("claim.code")}</span>
              <input
                name="code"
                required
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={12}
                className="block min-h-12 w-full rounded-md border border-border bg-white px-4 font-mono text-lg tracking-widest uppercase"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-bold">{t("claim.firstName")}</span>
              <input name="firstName" required maxLength={40} autoComplete="given-name" className="block min-h-12 w-full rounded-md border border-border bg-white px-4" />
              <span className="block text-sm text-muted">{t("claim.firstNameHint")}</span>
            </label>
            {/* Honeypot: hidden from people and assistive tech. */}
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" name="consent" required className="mt-1 size-5 shrink-0 accent-blue-600" />
              <span>{t("claim.consent")}</span>
            </label>
            {error && (
              <p role="alert" className="font-semibold text-danger">
                {error}
              </p>
            )}
            <Button type="submit" variant="secondary" disabled={busy}>
              {busy ? t("claim.submitting") : t("claim.submit")}
            </Button>
          </form>
        )}
      </Modal>
    </>
  );
}
