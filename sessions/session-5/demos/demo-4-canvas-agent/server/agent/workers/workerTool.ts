import { configure, defineTool, LiveDoc } from "@earendil-works/pi-durable";
import type { Extension } from "@earendil-works/pi-durable";
import { bool, obj, oneOf, opt, str } from "@earendil-works/pi-schema";

import { textResult } from "../tools/textResult.ts";
import { AnchorTask } from "./AnchorTask.ts";
import { WORKER_INSTRUCTIONS } from "./instructions.ts";
import type { reporterTask } from "./reporterTask.ts";
import { WorkerDoc } from "./WorkerDoc.ts";
import { WorkersDoc } from "./WorkersDoc.ts";

type Options = { workerExtensions: Extension[]; reporter: ReturnType<typeof reporterTask> };

// The coordinator's only way to change the canvas: it hands the work to workers, each its own durable conversation with
// the drawing tools, and goes back to answering people while they draw
export const workerTool = ({ workerExtensions, reporter }: Options) =>
	defineTool({
		name: "worker",
		description:
			"Manage the workers that draw on the canvas for you. Actions: start (name, brief: a new worker with a short topic name and a self-contained brief), send (name, brief: more work or a correction for an existing worker; followUp: true queues it after its current work instead of steering it), stop (name: aborts its current work), status (name, or every worker without one). Each worker's answer is reported back to you when it finishes.",
		parameters: obj({ action: oneOf(["start", "send", "stop", "status"]), name: opt(str()), brief: opt(str()), followUp: opt(bool()) }),
		// A call interrupted by a crash is not rerun: repeating a stop could stop newer work. The model sees the call was
		// interrupted and can check with status
		replay: "unsafe",
		execute: async ({ action, name: requested, brief, followUp }, api, context) => {
			// The name labels the worker's cursor, and models sometimes leave quotes or punctuation around it
			// The name is also the worker's @handle, so it becomes one lowercase word
			const name =
				requested
					?.toLowerCase()
					.replace(/[^\p{L}\p{N}]+/gu, "-")
					.replace(/^-+|-+$/g, "") || undefined;
			const state = (await api.snapshot(WorkersDoc, api.conversationId, context)) ?? { workers: {}, reporters: {} };

			if (action === "status") {
				const lines: string[] = [];

				for (const each of name == null ? Object.keys(state.workers) : [name]) {
					const found = state.workers[each];

					if (found != null) {
						const busy = (await api.snapshot(LiveDoc, found.conversationId, context))?.run != null;

						lines.push(`${each}: ${busy ? "working" : "idle"}`);
					}
				}

				return textResult(lines.length === 0 ? "No workers." : lines.join("\n"));
			}

			if (name == null) {
				return textResult(`${action} needs a name.`, true);
			}

			const known = state.workers[name];

			if (action !== "start" && known == null) {
				return textResult(`No worker named ${name}.`, true);
			}

			if (action === "stop") {
				await (await api.conversation(known!.conversationId, context))!.abort(context);

				return textResult(`Stopped ${name}.`);
			}

			if (brief == null) {
				return textResult(`${action} needs a brief.`, true);
			}

			const result = await api.commit(async (tx) => {
				const workers = await tx.doc(WorkersDoc, api.conversationId);
				const background = { ownership: { kind: "conversation" }, background: true } as const;

				if (action === "start") {
					if (workers.workers[name] != null) {
						return { text: `${name} already exists; use send.`, isError: true };
					}

					const anchor = await tx.createTask(AnchorTask, null, background);
					const child = await tx.createConversation({ ownership: { kind: "task", taskId: anchor } });

					// It starts as a copy of the coordinator's agent, with the drawing tools in place of the worker tool
					await configure(tx, child.id, { extensions: workerExtensions, instructions: WORKER_INSTRUCTIONS(name) });
					(await tx.doc(WorkerDoc, child.id)).name = name;
					workers.workers[name] = { conversationId: child.id, reported: [] };
				}

				const conversationId = workers.workers[name]!.conversationId;

				workers.reporters[api.taskId] = await tx.createTask(
					reporter,
					{ name, conversationId, message: brief, followUp: action === "send" && followUp === true },
					background,
				);

				return { text: action === "send" ? `Sent to ${name}.` : `Started ${name}.`, isError: false };
			}, context);

			return textResult(result.text, result.isError);
		},
	});
