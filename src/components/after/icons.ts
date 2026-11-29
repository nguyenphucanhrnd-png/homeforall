import {
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Camera,
  ClipboardCheck,
  CloudDrizzle,
  EyeOff,
  Feather,
  Flag,
  Globe,
  Lock,
  Smile,
  Sparkles,
  Stethoscope,
  Users,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { Appetite, Energy, Mood, UpdateKind, Visibility } from "@/lib/after/types";

// Every chip carries an icon + text; colour is never the only signal.

export const MOOD_ICON: Record<Mood, LucideIcon> = {
  happy: Smile,
  calm: Feather,
  shy: EyeOff,
  playful: Sparkles,
  anxious: CloudDrizzle,
};

export const ENERGY_ICON: Record<Energy, LucideIcon> = { low: BatteryLow, normal: BatteryMedium, high: BatteryFull };
export const APPETITE_ICON: Record<Appetite, LucideIcon> = { poor: Utensils, normal: Utensils, good: Utensils };

export const KIND_ICON: Record<UpdateKind, LucideIcon> = {
  checkin: ClipboardCheck,
  photo: Camera,
  vet: Stethoscope,
  milestone: Flag,
};

export const VISIBILITY_ICON: Record<Visibility, LucideIcon> = { public: Globe, rescue: Users, private: Lock };
