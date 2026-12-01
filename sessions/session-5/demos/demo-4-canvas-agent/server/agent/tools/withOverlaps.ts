import type { CanvasPeer } from "../../canvas/peer.ts";
import { overlaps } from "../../canvas/overlaps.ts";
import { textResult } from "./textResult.ts";

// The open tabs grow a new shape to fit its text a moment after it arrives, and that growth can be what makes it
// overlap, so the check waits for it
const FIT_MS = 700;

// Appends the overlaps the change caused to a tool's answer, so the model fixes them before it moves on
export const withOverlaps = async (peer: CanvasPeer, ids: string[], text: string) => {
	await new Promise((resolve) => setTimeout(resolve, FIT_MS));

	const problems = overlaps(peer.shapes(), new Set(ids));

	return textResult(
		problems.length === 0
			? text
			: [text, "", "Layout problems to fix now, by moving or resizing shapes with update:", ...problems.map((line) => `- ${line}`)].join("\n"),
	);
};
