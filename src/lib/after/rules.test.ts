import { describe, expect, it } from "vitest";
import { claimSchema, dayAtHome, dueCheckin, needsConcernHint, noteProblem, updateInputSchema } from "./rules";
import { visibleTo } from "./types";

const DAY = 86_400_000;
const now = new Date("2026-11-29T10:00:00+07:00");
const ago = (d: number) => new Date(now.getTime() - d * DAY);

describe("dayAtHome", () => {
  it("counts whole days since adoption", () => {
    expect(dayAtHome(ago(30), now)).toBe(30);
    expect(dayAtHome(now, now)).toBe(0);
  });
});

describe("concern hint", () => {
  it("shows for poor appetite, anxious + low energy, or the worried tick", () => {
    expect(needsConcernHint({ appetite: "poor", mood: "happy", energy: "high", worried: false })).toBe(true);
    expect(needsConcernHint({ appetite: "good", mood: "anxious", energy: "low", worried: false })).toBe(true);
    expect(needsConcernHint({ appetite: null, mood: null, energy: null, worried: true })).toBe(true);
  });
  it("stays quiet otherwise", () => {
    expect(needsConcernHint({ appetite: "normal", mood: "anxious", energy: "normal", worried: false })).toBe(false);
  });
});

describe("check-in cadence", () => {
  it("is due once a milestone passes without an update", () => {
    expect(dueCheckin(ago(8), null, now)).toBe(7);
    expect(dueCheckin(ago(8), ago(6), now)).toBe(7); // last update on day 2
  });
  it("is not due when an update covered the milestone or none reached yet", () => {
    expect(dueCheckin(ago(8), ago(0), now)).toBeNull();
    expect(dueCheckin(ago(2), null, now)).toBeNull();
  });
});

describe("notes", () => {
  it("rejects links, emails and phone numbers", () => {
    expect(noteProblem("xem https://example.com")).toBe("url");
    expect(noteProblem("zalo: 0901 234 567")).toBe("phone");
    expect(noteProblem("mail me a@b.vn")).toBe("email");
    expect(noteProblem("Bé tăng 0,4 kg sau 3 tuần.")).toBeNull();
  });
  it("cleans control characters and enforces 500 characters", () => {
    const ok = updateInputSchema.safeParse({ note: "Bé\u0000 khỏe‮" });
    expect(ok.success && ok.data.note).toBe("Bé khỏe");
    expect(updateInputSchema.safeParse({ note: "a".repeat(501) }).success).toBe(false);
  });
  it("rounds weight to one decimal and bounds it", () => {
    const r = updateInputSchema.safeParse({ weightKg: "3,46" });
    expect(r.success && r.data.weightKg).toBe(3.5);
    expect(updateInputSchema.safeParse({ weightKg: "41" }).success).toBe(false);
  });
  it("treats a filled honeypot as invalid", () => {
    expect(updateInputSchema.safeParse({ website: "spam" }).success).toBe(false);
  });
});

describe("claim", () => {
  it("normalises the code and requires consent", () => {
    const r = claimSchema.safeParse({ petCode: "HFA-0001", code: "abcd-efgh", firstName: " Lan ", consent: true });
    expect(r.success && r.data.code).toBe("ABCDEFGH");
    expect(claimSchema.safeParse({ petCode: "HFA-0001", code: "ABCDEFGH", firstName: "Lan", consent: false }).success).toBe(false);
  });
  it("refuses look-alike characters and contact details in the name", () => {
    expect(claimSchema.safeParse({ petCode: "HFA-0001", code: "ABCDEFG0", firstName: "Lan", consent: true }).success).toBe(false);
    expect(claimSchema.safeParse({ petCode: "HFA-0001", code: "ABCDEFGH", firstName: "Lan 0901234567", consent: true }).success).toBe(false);
  });
});

describe("visibility", () => {
  const u = (visibility: "public" | "rescue" | "private", status: "published" | "hidden" = "published") => ({ visibility, status });
  it("public sees only published public updates", () => {
    expect(visibleTo(u("public"), "public")).toBe(true);
    expect(visibleTo(u("rescue"), "public")).toBe(false);
    expect(visibleTo(u("public", "hidden"), "public")).toBe(false);
  });
  it("the rescue group never sees private updates; the owner sees all", () => {
    expect(visibleTo(u("rescue"), "rescue")).toBe(true);
    expect(visibleTo(u("private"), "rescue")).toBe(false);
    expect(visibleTo(u("private", "hidden"), "owner")).toBe(true);
  });
});
