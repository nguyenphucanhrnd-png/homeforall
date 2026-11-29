"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { unlockFollowUp } from "./actions";

/** Setting the cookie in the Server Action re-renders the page, which then shows the list. */
export function KeyForm() {
  const t = useTranslations("after.followUp");
  const [state, action, pending] = useActionState(unlockFollowUp, { error: false });

  return (
    <form action={action} className="max-w-md space-y-4 rounded-lg bg-white p-6 shadow-soft">
      <label className="block space-y-1">
        <span className="font-bold">{t("key")}</span>
        <input name="key" type="password" required autoComplete="off" className="block min-h-12 w-full rounded-md border border-border bg-white px-4" />
      </label>
      {state.error && (
        <p role="alert" className="font-semibold text-danger">
          {t("keyWrong")}
        </p>
      )}
      <Button type="submit" variant="secondary" disabled={pending}>
        {t("keySubmit")}
      </Button>
    </form>
  );
}
