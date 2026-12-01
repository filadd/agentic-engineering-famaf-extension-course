import { defineDoc } from "@earendil-works/pi-durable";

export type Watch = { frameId: string; instruction: string };

// Kept on each worker's own conversation: its name, so its tools know which participant on the canvas it is, and the
// frame it watches during an ongoing activity, so the watch survives a restart
export const WorkerDoc = defineDoc<{ name: string; watch: Watch | null }>({
	kind: "app.worker",
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	checkpointWhen: () => false,
	initial: () => ({ name: "", watch: null }),
});
