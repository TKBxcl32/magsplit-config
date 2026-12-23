import { existsSync } from "node:fs"
import { sveltekit } from "@sveltejs/kit/vite"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [tailwindcss(), sveltekit()],
  define: {
    __BUNDLED_FIRMWARE__: existsSync("static/firmware/magsplit_left.bin"),
  },
})
