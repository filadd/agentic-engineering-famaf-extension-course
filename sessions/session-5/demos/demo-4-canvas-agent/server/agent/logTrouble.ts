import type { Context } from "@earendil-works/chord/context";
import { LiveDoc } from "@earendil-works/pi-durable";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";

const EVERY_MS = 2000;

// A model error is retried after a backoff, and a run can end without an answer; neither shows in the tool log, so a
// slow agent would look stuck. This prints each new retry and failure of the coordinator and of every worker
export const logTrouble = (harness: Harness, agents: () => Promise<{ label: string; id: ConversationId }[]>, context: Context) => {
	const seen = new Map<string, string>();

	const check = async () => {
		for (const { label, id } of await agents()) {
			const live = await harness.snapshot(LiveDoc, id, context);
			const retry = live?.generation?.retry;
			const problem =
				retry != null
					? `model error, retrying in ${Math.max(0, Math.round((retry.at - Date.now()) / 1000))}s: ${retry.error}`
					: live?.runFailure != null
						? `the run ended without an answer (${live.runFailure.reason}): ${live.runFailure.detail ?? ""}`
						: "";

			if (problem !== "" && seen.get(label) !== problem) {
				console.log(`[${label}] ${problem}`);
			}

			seen.set(label, problem);
		}
	};

	setInterval(() => void check().catch(() => {}), EVERY_MS);
};
