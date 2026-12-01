import type { TLSocketRoom } from "@tldraw/sync-core";
import type { TLRecord } from "@tldraw/tlschema";

import { CanvasPeer } from "./peer.ts";

const COORDINATOR = "coordinator";
const COORDINATOR_COLOR = "#8b5cf6";
const WORKER_COLORS = ["#0ea5e9", "#f97316", "#10b981", "#e11d48", "#a16207", "#6366f1"];

// One participant on the canvas per agent: the coordinator, and each worker with its own name and colour, connected the
// first time the agent acts and kept while the server runs
export const createAgentPeers = (room: TLSocketRoom<TLRecord>) => {
	const peers = new Map<string, Promise<CanvasPeer>>();
	let workers = 0;

	const peer = (key: string, name: string, color: () => string) => {
		if (!peers.has(key)) {
			peers.set(key, CanvasPeer.connect(room, { name, color: color() }));
		}

		return peers.get(key)!;
	};

	return {
		coordinator: () => peer(COORDINATOR, "Agent", () => COORDINATOR_COLOR),
		worker: (key: string, name: string) => peer(key, `Agent · ${name}`, () => WORKER_COLORS[workers++ % WORKER_COLORS.length]),
		release: async (key: string) => (await peers.get(key))?.leave(),
	};
};

export type AgentPeers = ReturnType<typeof createAgentPeers>;
