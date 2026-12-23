<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.
-->

<script lang="ts">
  import Switch from "$lib/components/switch.svelte"
  import { Button } from "$lib/components/ui/button"
  import { t } from "$lib/i18n/index.svelte"
  import { keyboardContext } from "$lib/keyboard"
  import { toast } from "svelte-sonner"
  import { keyCalibrationQueryContext } from "../queries/key-calibration-query.svelte"
  import { optionsQueryContext } from "../queries/options-query.svelte"

  const { demo } = keyboardContext.get()
  const cal = keyCalibrationQueryContext.get()
  const optionsQuery = optionsQueryContext.get()
  const { current: options } = $derived(optionsQuery.options)

  let busy = $state(false)

  async function run(rest: boolean, bottom: boolean) {
    busy = true
    try {
      await cal.calibrate(rest, bottom)
      toast.success(
        t(
          bottom
            ? "Bottom-out values cleared. Press each selected key all the way down once."
            : "Rest values re-measured.",
        ),
      )
    } catch (err) {
      toast.error(String(err))
    } finally {
      busy = false
    }
  }
</script>

<div class="flex flex-col gap-3 rounded-md border p-3">
  <div class="font-semibold">{t("Per-Key Calibration")}</div>
  <p class="text-sm text-muted-foreground">{t("keycal.desc")}</p>

  {#if cal.supported === false}
    <p class="text-sm text-destructive">{t("keycal.unsupported")}</p>
  {:else}
    <Switch
      bind:checked={
        () => options?.autoCalibration ?? true,
        (v) => options && optionsQuery.set({ data: { ...options, autoCalibration: v } })
      }
      description="autocal.desc"
      disabled={demo || !options || cal.supported !== true}
      id="auto-calibration"
      title="Automatic Calibration"
    />
    <div class="grid grid-cols-2 gap-x-4 text-sm">
      <span class="text-muted-foreground">{t("Median range")}</span>
      <span class="font-mono">{cal.medianRange}</span>
      <span class="text-muted-foreground">{t("Selected keys")}</span>
      <span class="font-mono">{cal.selected.length}</span>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onclick={() => cal.selectWeak()} disabled={!cal.data}>
        {t("Select Weak Keys")}
      </Button>
      <Button size="sm" variant="outline" onclick={() => (cal.selected = [])}>
        {t("Clear Selection")}
      </Button>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={busy || demo || cal.selected.length === 0}
        onclick={() => run(true, false)}
      >
        {t("Re-measure Rest")}
      </Button>
      <Button
        size="sm"
        variant="destructive"
        disabled={busy || demo || cal.selected.length === 0}
        onclick={() => run(false, true)}
      >
        {t("Relearn Bottom-Out")}
      </Button>
    </div>
  {/if}
</div>
