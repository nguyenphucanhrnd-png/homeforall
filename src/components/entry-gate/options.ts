import { Heart, PawPrint, Utensils, type LucideIcon } from "lucide-react";

export type EntryGateOptionId = "pets" | "food" | "cuties";

export type EntryGateOption = {
  id: EntryGateOptionId;
  /** Key under messages → entryGate.options. */
  labelKey: EntryGateOptionId;
  /** `continue`: close the gate and go on to the intent dialog. `gag`: the 502 joke screen. */
  action: "continue" | "gag";
  icon: LucideIcon;
};

/** Answers to "Chó & mèo là…", in display order. */
export const ENTRY_GATE_OPTIONS: readonly EntryGateOption[] = [
  { id: "pets", labelKey: "pets", action: "continue", icon: PawPrint },
  { id: "food", labelKey: "food", action: "gag", icon: Utensils },
  { id: "cuties", labelKey: "cuties", action: "continue", icon: Heart },
];
