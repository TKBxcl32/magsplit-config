/*
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version.
 */

// UI language (English / Japanese).  Strings are keyed by their English text:
// t("Remap") returns the Japanese entry from ja.ts when Japanese is selected,
// the English text otherwise.  Message IDs ("landing.desc") take their English
// text from en.ts.  `{name}` placeholders are filled from `vars`.

import { en } from "./en"
import { ja } from "./ja"

export type Lang = "en" | "ja"
const STORAGE_KEY = "magsplit-lang"

function initialLang(): Lang {
  if (typeof localStorage !== "undefined") {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === "en" || saved === "ja") return saved
  }
  if (typeof navigator !== "undefined" && navigator.language?.startsWith("ja"))
    return "ja"
  return "en"
}

let current = $state<Lang>(initialLang())

export const i18n = {
  get lang() {
    return current
  },
  set lang(v: Lang) {
    current = v
    if (typeof localStorage !== "undefined")
      localStorage.setItem(STORAGE_KEY, v)
    if (typeof document !== "undefined") document.documentElement.lang = v
  },
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = (current === "ja" ? ja[key] : undefined) ?? en[key] ?? key
  if (vars)
    for (const [k, v] of Object.entries(vars))
      s = s.replaceAll(`{${k}}`, String(v))
  return s
}
