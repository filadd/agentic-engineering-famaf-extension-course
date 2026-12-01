import { defineDoc } from "@earendil-works/pi-durable";
import type { ConversationId, EntryId, TaskId } from "@earendil-works/pi-durable";

export type Worker = {
	conversationId: ConversationId;
	/** Answers already reported to the coordinator: several messages can end in one answer, reported once */
	reported: EntryId[];
};

// Kept on the coordinator's conversation: its workers by name, and the reporter started by each worker call
export const WorkersDoc = defineDoc<{ workers: Record<string, Worker>; reporters: Record<string, TaskId> }>({
	kind: "app.workers",
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	checkpointWhen: () => false,
	initial: () => ({ workers: {}, reporters: {} }),
});
