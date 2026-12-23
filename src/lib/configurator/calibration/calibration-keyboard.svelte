<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
  import * as KeyButton from "$lib/components/key-button"
  import { KeyboardEditorKeyboard } from "$lib/components/keyboard-editor"
  import { displayDistance } from "$lib/distance"
  import { t } from "$lib/i18n/index.svelte"
  import { keyboardContext } from "$lib/keyboard"
  import { cn } from "$lib/utils"
  import { analogInfoQueryContext } from "../queries/analog-info-query.svelte"
  import { keyCalibrationQueryContext } from "../queries/key-calibration-query.svelte"

  const { demo } = keyboardContext.get()
  const { current: analogInfo } = $derived(
    analogInfoQueryContext.get().analogInfo,
  )
  const cal = keyCalibrationQueryContext.get()
</script>

<KeyboardEditorKeyboard>
  {#snippet keyGenerator(key)}
    {#if !analogInfo && !demo}
      <KeyButton.Skeleton />
    {:else}
      {@const d = cal.data?.[key]}
      <KeyButton.Root
        class={cn(cal.isWeak(key) && "text-destructive")}
        data-state={cal.isSelected(key) ? "on" : "off"}
        onclick={() => cal.toggle(key)}
        size="sm"
        title={d
          ? `${t("Rest")}: ${d.restValue}  ${t("Bottom")}: ${d.bottomOutValue}  ${t("Range")}: ${cal.range(key)}`
          : undefined}
      >
        {#if analogInfo}
          <span>{analogInfo[key].adcValue}</span>
          <span>{displayDistance(analogInfo[key].distance)}</span>
        {/if}
        {#if d}
          <span class="font-semibold">Δ{cal.range(key)}</span>
        {/if}
      </KeyButton.Root>
    {/if}
  {/snippet}
</KeyboardEditorKeyboard>
