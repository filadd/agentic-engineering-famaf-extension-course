import { defineExtension, GenerationTask, hook, section, ToolTask } from "@earendil-works/pi-durable";

import type { AgentPeers } from "../canvas/agentPeers.ts";
import type { Screenshots } from "../canvas/screenshots.ts";
import { latestImageOnly } from "./latestImageOnly.ts";
import { CANVAS_INSTRUCTIONS, COORDINATOR_INSTRUCTIONS, DRAWING_INSTRUCTIONS } from "./instructions.ts";
import { connectTool } from "./tools/connect.ts";
import { createTool } from "./tools/create.ts";
import { deleteTool } from "./tools/delete.ts";
import { lookTool } from "./tools/look.ts";
import { peerResolver } from "./tools/peerOf.ts";
import { sayTool } from "./tools/say.ts";
import { screenshotTool } from "./tools/screenshot.ts";
import { updateTool } from "./tools/update.ts";
import { unwatchTool, watchTool } from "./tools/watch.ts";
import { reporterTask } from "./workers/reporterTask.ts";
import { AnchorTask } from "./workers/AnchorTask.ts";
import { WorkerDoc } from "./workers/WorkerDoc.ts";
import { workerTool } from "./workers/workerTool.ts";

// The agents' whole environment is the canvas. Every agent can look and talk; the coordinator hands out the work, and
// only the workers draw and watch frames. A worker can delete only what the agents drew
export const canvasExtensions = (peers: AgentPeers, screenshots: Screenshots) => {
	const peerOf = peerResolver(peers);

	const canvas = defineExtension({
		name: "canvas",
		tools: [lookTool(peerOf), screenshotTool(screenshots, peerOf)],
		sections: [section("canvas", () => CANVAS_INSTRUCTIONS, { tag: false })],
		hooks: [
			hook(GenerationTask, { beforeRequest: ({ messages }) => ({ messages: latestImageOnly(messages) }) }),
			hook(ToolTask, {
				beforeTool: async (call, api, context) => {
					const worker = await api.snapshot(WorkerDoc, api.conversationId, context);

					const args = JSON.stringify(call.arguments);

					console.log(
						`[${worker == null || worker.name === "" ? "coordinator" : worker.name}] ${call.name} ${args.length > 400 ? `${args.slice(0, 400)}…` : args}`,
					);
				},
			}),
		],
	});

	const drawing = defineExtension({
		name: "drawing",
		tools: [createTool(peerOf), connectTool(peerOf), updateTool(peerOf), deleteTool(peerOf), sayTool(peerOf), watchTool(peerOf), unwatchTool()],
		sections: [section("drawing", () => DRAWING_INSTRUCTIONS, { tag: false })],
	});

	const reporter = reporterTask(peers);

	const coordinator = defineExtension({
		name: "coordinator",
		tools: [sayTool(peerOf), workerTool({ workerExtensions: [canvas, drawing], reporter })],
		tasks: [AnchorTask, reporter],
		sections: [section("coordinator", () => COORDINATOR_INSTRUCTIONS, { tag: false })],
	});

	return { all: [canvas, drawing, coordinator], coordinator: [canvas, coordinator] };
};
