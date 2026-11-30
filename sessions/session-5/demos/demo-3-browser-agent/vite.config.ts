import { defineConfig } from "vite";
import type { ProxyOptions } from "vite";

// The browser sends every localhost cookie (from any app run locally) with the proxied request, and a large
// Cookie header makes the provider answer 431. The providers authenticate with the API key, so the proxy drops it.
const dropCookies: ProxyOptions["configure"] = (proxy) => {
	proxy.on("proxyReq", (proxyReq) => proxyReq.removeHeader("cookie"));
};

export default defineConfig({
	server: {
		// Z.AI and OpenAI send no CORS headers, so in dev the app (src/agent.ts) calls them through this proxy.
		proxy: {
			"/api/zai": {
				target: "https://api.z.ai",
				changeOrigin: true,
				rewrite: (path) => path.replace(/^\/api\/zai/, "/api"),
				configure: dropCookies,
			},
			"/api/openai": {
				target: "https://api.openai.com",
				changeOrigin: true,
				rewrite: (path) => path.replace(/^\/api\/openai/, ""),
				configure: dropCookies,
			},
		},
	},
});
