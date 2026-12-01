import { AssistantEntry, defineTask } from "@earendil-works/pi-durable";
import type { ConversationId } from "@earendil-works/pi-durable";

import type { AgentPeers } from "../../canvas/agentPeers.ts";
import { WorkersDoc } from "./WorkersDoc.ts";

type ReporterInput = { name: string; conversationId: ConversationId; message: string; followUp: boolean };
type ReporterState = { phase: "deliver" } | { phase: "report"; report?: string };

// Delivers one message to a worker, waits for its answer and posts it to the coordinator as a follow-up input. It is a
// background task, saved at each phase: after a restart it goes on from the last one, and the request ids keep the
// worker from getting the message twice and the coordinator from getting the report twice
export const reporterTask = (peers: AgentPeers) =>
	defineTask<ReporterInput, ReporterState, null>({
		name: "app.worker-reporter",
		version: 1,
		initial: () => ({ phase: "deliver" }),
		phases: {
			deliver: async (reporter, runtime, context) => {
				const { name, conversationId, message, followUp } = reporter.input;
				const worker = (await runtime.conversation(conversationId, context))!;
				const submission = await worker.submit(
					{ type: "input", content: `Brief from the coordinator:\n${message}`, whenBusy: followUp ? "followUp" : "steer", requestId: `worker:${reporter.id}` },
					context,
				);
				const settled = await submission.wait(context);

				void peers.release(String(conversationId));

				await runtime.commit(async (tx) => {
					const next = (report?: string) => ({ status: "running", checkpoint: { phase: "report", report } }) as const;

					if (settled.status === "unanswered") {
						return next(settled.reason === "aborted" ? undefined : `[worker ${name} failed: ${settled.reason}]`);
					}

					if (settled.type !== "input") {
						return next();
					}

					const known = (await tx.doc(WorkersDoc, runtime.conversationId)).workers[name]!;

					if (known.reported.includes(settled.answer)) {
						return next();
					}

					known.reported.push(settled.answer);

					const answer = (await tx.entry(AssistantEntry, settled.answer))?.model?.[0];
					const text = answer?.role === "assistant" ? answer.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("") : "";

					return next(`[worker ${name} finished] ${text}`);
				}, context);
			},
			report: async (reporter, runtime, context) => {
				const report = reporter.state.checkpoint.report;

				if (report != null) {
					const coordinator = (await runtime.conversation(runtime.conversationId, context))!;

					await coordinator.submit({ type: "input", content: report, whenBusy: "followUp", requestId: `worker-report:${reporter.id}` }, context);
				}

				await runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context);
			},
		},
		abort: (_reporter, runtime, context) => runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
	});
