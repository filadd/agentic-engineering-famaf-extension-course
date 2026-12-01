import { defineTool } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";

import { WorkerDoc } from "../workers/WorkerDoc.ts";
import type { PeerOf } from "./peerOf.ts";
import { shapeIdOf } from "./shapeIdOf.ts";
import { textResult } from "./textResult.ts";

export const watchTool = (peerOf: PeerOf) =>
	defineTool({
		name: "watch",
		description:
			"Start an ongoing activity in a frame you created. From then on you get a message each time a person finishes writing a shape inside the frame, or moves one in, out or around it, and every @agent or @your-name written inside the frame comes to you instead of the coordinator. The instruction says what to do with each change and is repeated in every message. One watch at a time; a new one replaces the last. Call unwatch when the activity ends.",
		parameters: obj({ frame: str(), instruction: str() }),
		execute: async ({ frame, instruction }, api, context) => {
			const peer = await peerOf(api, context);
			const frameId = shapeIdOf(frame);

			if (peer.shape(frameId)?.type !== "frame") {
				return textResult(`${frame} is not a frame. Create a frame for the activity first and pass its id.`, true);
			}

			await api.commit(async (tx) => {
				(await tx.doc(WorkerDoc, api.conversationId)).watch = { frameId, instruction };
			}, context);

			return textResult(`Watching ${frameId}.`);
		},
	});

export const unwatchTool = () =>
	defineTool({
		name: "unwatch",
		description: "End the ongoing activity: stop getting messages about the frame you watch.",
		parameters: obj({}),
		execute: async (_args, api, context) => {
			await api.commit(async (tx) => {
				(await tx.doc(WorkerDoc, api.conversationId)).watch = null;
			}, context);

			return textResult("Stopped watching.");
		},
	});
