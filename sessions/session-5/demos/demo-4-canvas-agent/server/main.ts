import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage } from "node:http";
import { join, resolve } from "node:path";

import type { TLShapeId } from "@tldraw/tlschema";
import { WebSocketServer } from "ws";

import { startAgent } from "./agent/startAgent.ts";
import { createAgentPeers } from "./canvas/agentPeers.ts";
import { openRoom } from "./canvas/room.ts";
import { createScreenshots } from "./canvas/screenshots.ts";
import { serveDist } from "./serveDist.ts";
import { createDispatcher } from "./triggers/createDispatcher.ts";
import type { ChatMessage } from "./triggers/requests.ts";
import { trackActivity } from "./triggers/trackActivity.ts";

const PORT = Number(process.env.PORT ?? 5174);
const APP_DIR = resolve(import.meta.dirname, "..");
const DATA_DIR = join(APP_DIR, "data");

const readBody = async (req: IncomingMessage) => {
	const chunks: Buffer[] = [];

	for await (const chunk of req) {
		chunks.push(chunk);
	}

	return Buffer.concat(chunks);
};

const readJson = async <T>(req: IncomingMessage) => JSON.parse((await readBody(req)).toString()) as T;

mkdirSync(DATA_DIR, { recursive: true });

const { room, save } = openRoom(join(DATA_DIR, "canvas.json"));
const peers = createAgentPeers(room);
const peer = await peers.coordinator();
const screenshots = createScreenshots(room, join(DATA_DIR, "screenshots"));
const agents = await startAgent(peers, screenshots, DATA_DIR);
const dispatcher = createDispatcher({ peer, peers, agents, activity: trackActivity(peer) });

const server = createServer();

// npm start serves the bundle npm run build made, one file for the whole app; npm run dev serves the sources through Vite,
// which reloads on every edit but sends each module as its own file
const app = process.argv.includes("--dist")
	? serveDist(join(APP_DIR, "dist"))
	: await import("vite").then(async ({ createServer: createVite }) => {
			const vite = await createVite({
				root: APP_DIR,
				appType: "spa",
				// The tunnels (npm run tunnel, npm run tunnel:ngrok) serve the canvas from their own hosts, which Vite refuses by default
				server: {
					middlewareMode: true,
					hmr: { server },
					allowedHosts: [".trycloudflare.com", ".ngrok-free.app", ".ngrok-free.dev", ".ngrok.app", ".ngrok.dev"],
				},
			});

			return vite.middlewares;
		});

server.on("request", (req, res) => {
	if (req.method === "POST" && req.url === "/api/chat") {
		void readJson<ChatMessage>(req).then((message) => {
			res.end("ok");
			void dispatcher.chat(message);
		});

		return;
	}

	if (req.method === "POST" && req.url?.startsWith("/api/screenshot?") === true) {
		const id = new URL(req.url, "http://localhost").searchParams.get("id") ?? "";

		void readBody(req).then((image) => {
			res.end("ok");
			screenshots.receive(id, image, (req.headers["x-screenshot-error"] as string | undefined) ?? null);
		});

		return;
	}

	if (req.method === "GET" && req.url === "/api/status") {
		void agents.status().then((status) => {
			res.setHeader("content-type", "application/json");
			res.end(JSON.stringify(status, null, 2));
		});

		return;
	}

	if (req.method === "POST" && req.url === "/api/edited") {
		void readJson<{ shapeId: TLShapeId; name: string }>(req).then(({ shapeId, name }) => {
			res.end("ok");
			void dispatcher.edited(shapeId, name);
		});

		return;
	}

	void app(req, res);
});

const sockets = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
	const url = new URL(req.url ?? "", "http://localhost");

	// Vite's hot reload socket shares the server
	if (url.pathname !== "/api/sync") {
		return;
	}

	sockets.handleUpgrade(req, socket, head, (ws) =>
		room.handleSocketConnect({ sessionId: url.searchParams.get("sessionId") ?? crypto.randomUUID(), socket: ws }),
	);
});

const stop = async () => {
	save();
	peer.close();
	await agents.close();
	process.exit(0);
};

process.once("SIGINT", stop);
process.once("SIGTERM", stop);

server.listen(PORT, "0.0.0.0", () => console.log(`Canvas on http://localhost:${PORT} (and on this machine's IP on the local network)`));
