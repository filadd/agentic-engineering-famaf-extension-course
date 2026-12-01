import type { Context } from "@earendil-works/chord/context";
import type { DocumentReader } from "@earendil-works/pi-durable";
import type { ConversationId } from "@earendil-works/pi-durable";

import type { AgentPeers } from "../../canvas/agentPeers.ts";
import type { CanvasPeer } from "../../canvas/peer.ts";
import { WorkerDoc } from "../workers/WorkerDoc.ts";

export type PeerOf = (api: DocumentReader & { conversationId: ConversationId }, context: Context) => Promise<CanvasPeer>;

// The same tools serve the coordinator and every worker; each call acts through the participant of the conversation
// that makes it, so each worker draws with its own cursor
export const peerResolver =
	(peers: AgentPeers): PeerOf =>
	async (api, context) => {
		const worker = await api.snapshot(WorkerDoc, api.conversationId, context);

		return worker == null || worker.name === "" ? peers.coordinator() : peers.worker(String(api.conversationId), worker.name);
	};
