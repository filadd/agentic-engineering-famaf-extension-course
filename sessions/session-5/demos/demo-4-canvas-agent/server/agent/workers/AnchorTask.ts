import { defineTask } from "@earendil-works/pi-durable";

// Owns a worker's conversation. A background task is a boundary: the coordinator's runs neither wait for what it owns
// nor abort it, so workers keep drawing while the coordinator takes the next request
export const AnchorTask = defineTask<null, { phase: "done" }, null>({
	name: "app.worker-anchor",
	version: 1,
	initial: () => ({ phase: "done" }),
	phases: {
		done: (_anchor, runtime, context) => runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context),
	},
	abort: (_anchor, runtime, context) => runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});
