"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { applyLook, changeLook, chosenLook, PHONE_IS_LIGHT } from "@/lib/look";
import { loadLook, LOOK_KEY } from "@/lib/storage";

/**
 * Keeps the page in the look this phone chose (lib/look.ts). The script in the head has already
 * set it before the first paint; this colors the browser's bars to match, follows the phone when
 * the choice is "Match phone", and follows a change made in another tab.
 */
export function LookKeeper() {
  const path = usePathname();
  useEffect(() => applyLook(), [path]);
  useEffect(() => {
    const phone = window.matchMedia(PHONE_IS_LIGHT);
    const onPhone = () => {
      if (chosenLook(loadLook()) === "auto") changeLook("auto");
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOOK_KEY) applyLook();
    };
    phone.addEventListener("change", onPhone);
    window.addEventListener("storage", onStorage);
    return () => {
      phone.removeEventListener("change", onPhone);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}
