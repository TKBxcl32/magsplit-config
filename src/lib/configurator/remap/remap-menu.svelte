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
  import FixedScrollArea from "$lib/components/fixed-scroll-area.svelte"
  import ModKeycodePicker from "../combos/mod-keycode-picker.svelte"
  import { displayLayoutContext, remapStateContext } from "../context.svelte"
  import { remapEditorContext } from "./remap-editor.svelte"
  import { bulkModsContext } from "../combos/bulk-mods.svelte"

  const allKeys = $derived(
    displayLayoutContext.get().displayKeys.map(({ key }) => key),
  )

  const remapState = remapStateContext.get()
  const { layer, key } = $derived(remapState)

  const editor = remapEditorContext.get()
  const bulkMods = bulkModsContext.get()
</script>

<FixedScrollArea class="p-4">
  <ModKeycodePicker
    bulkCount={remapState.keys.size}
    onBulk={(mods, mode) => bulkMods.apply(mods, mode)}
    onKeycodeSelected={(keycode) => {
      if (remapState.keys.size > 1) {
        // several keys selected: assign to all of them, keep the selection
        editor.assignSelected(keycode)
        return
      }
      if (key === null) return
      editor.apply(layer, new Map([[key, keycode]]))
      const index = allKeys.indexOf(key)
      remapState.key =
        index !== -1 && index + 1 < allKeys.length ? allKeys[index + 1] : null
    }}
  />
</FixedScrollArea>
