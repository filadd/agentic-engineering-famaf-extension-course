import { defineTool } from "@earendil-works/pi-durable";
import { arr, num, obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import type { Static } from "@earendil-works/pi-schema";
import { toRichText } from "@tldraw/tlschema";
import type { TLShape } from "@tldraw/tlschema";

import type { CanvasPeer } from "../../canvas/peer.ts";
import { mentionsAgent } from "../../triggers/mentionsAgent.ts";
import { modelText } from "./modelText.ts";
import type { PeerOf } from "./peerOf.ts";
import { shapeIdOf } from "./shapeIdOf.ts";
import { COLORS } from "./styles.ts";
import { textResult } from "./textResult.ts";
import { withOverlaps } from "./withOverlaps.ts";

const change = obj({ id: str(), text: opt(str()), color: opt(oneOf(COLORS)), x: opt(num()), y: opt(num()), w: opt(num()), h: opt(num()) });

const apply = async (peer: CanvasPeer, { id: requested, text, color, x, y, w, h }: Static<typeof change>) => {
	const id = shapeIdOf(requested);
	const shape = peer.shape(id);
	const view = peer.shapes().find((candidate) => candidate.id === id);

	if (shape == null || view == null) {
		return null;
	}

	await peer.pointAt(x ?? view.x, y ?? view.y);

	const props = { ...(shape.props as Record<string, unknown>) };

	if (text != null) {
		Object.assign(props, shape.type === "frame" ? { name: modelText(text) } : { richText: toRichText(modelText(text)) });
	}

	if (color != null && "color" in props) {
		props.color = color;
	}

	// A frame only grows: people make it bigger to have room for what they add, and the agent must not take it back
	const grows = shape.type === "frame";

	if (w != null && "w" in props) {
		props.w = grows ? Math.max(w, props.w as number) : w;
	}

	if (h != null && "h" in props) {
		props.h = grows ? Math.max(h, props.h as number) : h;

		// tldraw keeps the growth it added for the text at the old height; the tabs fit the box again from zero
		if ("growY" in props) {
			props.growY = 0;
		}
	}

	// A shape inside a frame keeps coordinates relative to the frame, so the page position is shifted back by it
	const offset = { x: view.x - shape.x, y: view.y - shape.y };

	// A text that still mentions @agent is marked as handled, so the agent's own edit is not taken as a new request
	const meta = text != null && mentionsAgent(text) ? { ...shape.meta, agentHandled: modelText(text) } : shape.meta;

	peer.put([{ ...shape, x: x == null ? shape.x : x - offset.x, y: y == null ? shape.y : y - offset.y, props, meta } as TLShape]);

	return id;
};

export const updateTool = (peerOf: PeerOf) =>
	defineTool({
		name: "update",
		description:
			"Change existing shapes, all the changes one piece of work needs in a single call: each change sets a shape's text (a frame's name), colour, position (page coordinates of its top-left corner) or size (boxes and frames; a frame can only grow). Leave out what stays the same. The changes apply in order, and the overlaps left after all of them are reported once.",
		parameters: obj({ changes: arr(change, { minItems: 1 }) }),
		executionMode: "sequential",
		execute: async ({ changes }, api, context) => {
			const peer = await peerOf(api, context);
			const updated: string[] = [];
			const missing: string[] = [];

			for (const each of changes) {
				const id = await apply(peer, each);

				(id == null ? missing : updated).push(id ?? each.id);
			}

			if (updated.length === 0) {
				return textResult(`No shape has the id ${missing.join(", ")}. Call look to read the ids.`, true);
			}

			return withOverlaps(
				peer,
				updated,
				[`Updated ${updated.join(", ")}.`, ...(missing.length === 0 ? [] : [`No shape has the id ${missing.join(", ")}; call look to read the ids.`])].join(
					" ",
				),
			);
		},
	});
