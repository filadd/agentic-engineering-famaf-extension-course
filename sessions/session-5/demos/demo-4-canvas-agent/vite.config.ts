import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// npm run build makes one JavaScript file and one stylesheet: over a tunnel, every extra file the browser asks for costs
// a round trip, and the dev server serves hundreds of them
export default defineConfig({
	plugins: [react()],
	build: {
		outDir: "dist",
		cssCodeSplit: false,
		rollupOptions: { output: { inlineDynamicImports: true } },
	},
});
