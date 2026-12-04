// @ts-check
import { defineConfig } from 'astro/config';

// https://xwarp.cc is the custom domain. Do not set `base`.
// A path prefix would break asset links on the apex domain.
export default defineConfig({
	site: 'https://xwarp.cc',
	markdown: {
		shikiConfig: {
			theme: 'github-dark',
		},
	},
});
