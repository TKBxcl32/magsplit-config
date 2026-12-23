import adapter from "@sveltejs/adapter-static"
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte"

// GitHub Pages: build with BASE_PATH=/<repo-name> (empty for local / user pages).
/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({ fallback: "404.html" }),
    paths: { base: process.env.BASE_PATH ?? "" },
  },
}

export default config
