import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { zaiProvider } from "@earendil-works/pi-ai/providers/zai";
import { AssistantEntry, createRegistry, Harness, InboxDoc, LiveDoc } from "@earendil-works/pi-durable";
import type { Conversation, ConversationId } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";

import type { AgentPeers } from "../canvas/agentPeers.ts";
import type { Screenshots } from "../canvas/screenshots.ts";
import { canvasExtensions } from "./canvasExtension.ts";
import { logTrouble } from "./logTrouble.ts";
import { WorkerDoc } from "./workers/WorkerDoc.ts";
import type { Watch } from "./workers/WorkerDoc.ts";
import { WorkersDoc } from "./workers/WorkersDoc.ts";

const MODEL = { provider: "zai", modelId: process.env.AGENT_MODEL ?? "glm-5.4" };

export type WorkerInfo = { name: string; conversationId: ConversationId; watch: Watch | null };

// The coordinator is one durable conversation for the whole canvas, stored in SQLite with its workers' conversations: a
// message that arrives while an agent works waits in its inbox, and work cut short by a restart goes on when the server
// starts again
export const startAgent = async (peers: AgentPeers, screenshots: Screenshots, dataDir: string) => {
	const context = BACKGROUND_CONTEXT;
	const models = createModels();
	const registry = createRegistry();
	const extensions = canvasExtensions(peers, screenshots);

	models.setProvider(zaiProvider());
	extensions.all.forEach((extension) => registry.install(extension));
	mkdirSync(dataDir, { recursive: true });

	// Messages that queue while an agent works reach it together in its next turn, so a burst of notes is one batch
	const harness = await Harness.open(
		await openNodeSqliteStorage(join(dataDir, "agent.sqlite")),
		{ models, registry, settings: { followUpMode: "all" } },
		context,
	);
	const root = await harness.root(context);

	await root.configure({ model: MODEL, extensions: extensions.coordinator }, context);
	harness.resume();

	const submit = async (conversation: Conversation, label: string, content: string) => {
		console.log(`[to ${label}] ${content.replaceAll("\n", "\n          ")}`);

		const settled = await (await conversation.submit({ type: "input", content }, context)).wait(context);

		if (settled.status === "done" && settled.type === "input") {
			const answer = await conversation.commit((tx) => tx.entry(AssistantEntry, settled.answer), context);
			const message = answer?.model?.[0];
			const text = message?.role === "assistant" ? message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("") : "";

			console.log(`[${label}] done${text === "" ? "" : `: ${text}`}`);
		} else {
			console.log(`[${label}] the message went unanswered: ${JSON.stringify(settled)}`);
		}
	};

	const workers = async (): Promise<WorkerInfo[]> => {
		const known = (await harness.snapshot(WorkersDoc, root.id, context))?.workers ?? {};

		return Promise.all(
			Object.entries(known).map(async ([name, { conversationId }]) => ({
				name,
				conversationId,
				watch: (await harness.snapshot(WorkerDoc, conversationId, context))?.watch ?? null,
			})),
		);
	};

	// A person's message straight to a worker: it answers them itself, and nothing is reported to the coordinator
	const tell = async (worker: WorkerInfo, content: string) => submit((await harness.conversation(worker.conversationId, context))!, worker.name, content);

	logTrouble(
		harness,
		async () => [{ label: "coordinator", id: root.id }, ...(await workers()).map(({ name, conversationId }) => ({ label: name, id: conversationId }))],
		context,
	);

	// What every agent is doing right now, for /api/status: its run, the model call or tools in flight, and its queue
	const status = async () =>
		Promise.all(
			[{ name: "coordinator", conversationId: root.id }, ...(await workers())].map(async ({ name, conversationId }) => {
				const live = await harness.snapshot(LiveDoc, conversationId, context);
				const inbox = await harness.snapshot(InboxDoc, conversationId, context);

				return {
					name,
					busy: live?.run != null,
					generation: live?.generation == null ? null : { attempt: live.generation.attempt, retry: live.generation.retry ?? null },
					tools: live?.tools?.map((tool) => ({ name: (tool as { name?: string }).name, status: (tool as { status?: string }).status })) ?? [],
					queued: inbox,
					runFailure: live?.runFailure ?? null,
				};
			}),
		);

	return { ask: (content: string) => submit(root, "coordinator", content), tell, workers, status, close: () => harness.close(context) };
};

export type Agents = Awaited<ReturnType<typeof startAgent>>;
