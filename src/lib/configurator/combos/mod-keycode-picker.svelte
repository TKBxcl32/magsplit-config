<!--
Keycode picker with modifier toggles (Mag Split LP): with Ctrl / Shift / Alt /
Win switched on, picking a normal key gives a modified key such as Ctrl+C
(stored in one of the profile's modified key slots).
-->

<script lang="ts">
  import KeycodeAccordion from "$lib/components/keycode-accordion.svelte"
  import { Toggle } from "$lib/components/ui/toggle"
  import { Button } from "$lib/components/ui/button"
  import { t } from "$lib/i18n/index.svelte"
  import { HMK_Mod, modsLabel } from "$lib/libhmk/combos"
  import { toast } from "svelte-sonner"
  import { assignModKey, canCarryMods } from "../lib/mod-keys"
  import { advancedKeysQueryContext } from "../queries/advanced-keys-query.svelte"
  import {
    combosQueryContext,
    modKeysQueryContext,
  } from "../queries/combos-query.svelte"
  import { keymapQueryContext } from "../queries/keymap-query.svelte"
  import { macrosQueryContext } from "../queries/macros-query.svelte"

  const {
    onKeycodeSelected,
    bulkCount = 0,
    onBulk,
  }: {
    onKeycodeSelected?: (keycode: number) => void
    /** number of selected keys; 2+ shows the add / remove buttons */
    bulkCount?: number
    onBulk?: (mods: number, mode: "add" | "remove") => void
  } = $props()

  const modKeysQuery = modKeysQueryContext.get()
  const keymapQuery = keymapQueryContext.get()
  const combosQuery = combosQueryContext.get()
  const advancedKeysQuery = advancedKeysQueryContext.get()
  const macrosQuery = macrosQueryContext.get()

  const modKeys = $derived(modKeysQuery.modKeys.current)
  const supported = $derived(modKeys !== null)

  // left-hand modifier bits; `right` moves them to the right-hand ones
  const modButtons = [
    { bit: HMK_Mod.LCTRL, label: "Ctrl" },
    { bit: HMK_Mod.LSHIFT, label: "Shift" },
    { bit: HMK_Mod.LALT, label: "Alt" },
    { bit: HMK_Mod.LGUI, label: "Win" },
  ]
  let leftMods = $state(0)
  let right = $state(false)
  const mods = $derived(right ? leftMods << 4 : leftMods)

  async function select(keycode: number) {
    if (mods === 0) {
      onKeycodeSelected?.(keycode)
      return
    }
    if (!modKeys) return
    if (!canCarryMods(keycode)) {
      toast.error(t("Modifiers can only be added to normal keys."))
      return
    }
    try {
      const assigned = assignModKey(modKeys, mods, keycode, {
        keymap: keymapQuery.keymap.current,
        combos: combosQuery.combos.current,
        advancedKeys: advancedKeysQuery.advancedKeys.current,
        macros: macrosQuery.macros.current,
      })
      if (assigned.table) await modKeysQuery.set({ data: assigned.table })
      onKeycodeSelected?.(assigned.keycode)
    } catch (err) {
      console.error(err)
      toast.error(t("All modified key slots are in use."))
    }
  }
</script>

<div class="flex flex-col gap-2">
  <div class="flex flex-wrap items-center gap-2 text-sm">
    <span class="text-muted-foreground">{t("Modifiers")}</span>
    {#each modButtons as { bit, label } (bit)}
      <Toggle
        bind:pressed={
          () => (leftMods & bit) !== 0,
          (v) => (leftMods = v ? leftMods | bit : leftMods & ~bit)
        }
        disabled={!supported}
        size="sm"
        variant="outline"
      >
        {label}
      </Toggle>
    {/each}
    <Toggle
      bind:pressed={right}
      disabled={!supported}
      size="sm"
      title={t("Send the right-hand modifiers (e.g. AltGr)")}
      variant="outline"
    >
      {t("Right")}
    </Toggle>
    {#if mods !== 0 && onBulk && bulkCount > 1}
      <Button onclick={() => onBulk(mods, "add")} size="sm">
        {t("Add {mods} to the {n} selected keys", {
          mods: modsLabel(mods),
          n: bulkCount,
        })}
      </Button>
      <Button onclick={() => onBulk(mods, "remove")} size="sm" variant="outline">
        {t("Remove {mods}", { mods: modsLabel(mods) })}
      </Button>
    {:else if mods !== 0}
      <span class="text-muted-foreground">
        {t("Pick a key to assign {mods} + key", { mods: modsLabel(mods) })}
      </span>
    {:else if !supported}
      <span class="text-muted-foreground">
        {t("Needs Mag Split LP firmware 1.5.0 or later.")}
      </span>
    {/if}
  </div>
  <KeycodeAccordion onKeycodeSelected={select} />
</div>
