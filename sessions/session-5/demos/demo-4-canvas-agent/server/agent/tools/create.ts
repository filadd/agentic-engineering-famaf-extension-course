import { defineTool } from "@earendil-works/pi-durable";
import { arr, lit, num, obj, oneOf, opt, str, union } from "@earendil-works/pi-schema";
import type { Static } from "@earendil-works/pi-schema";
import type { TLRecord } from "@tldraw/tlschema";

import type { CanvasPeer } from "../../canvas/peer.ts";
import type { PeerOf } from "./peerOf.ts";
import { boxRecord, frameRecord, noteRecord, textRecord } from "../../canvas/shapes.ts";
import { frameAt } from "./frameAt.ts";
import { modelText } from "./modelText.ts";
import { COLORS, GEOS } from "./styles.ts";
import { withOverlaps } from "./withOverlaps.ts";

const color = opt(oneOf(COLORS));

const item = union([
	obj({ kind: lit("note"), x: num(), y: num(), text: str(), color }),
	obj({
		kind: lit("box"),
		x: num(),
		y: num(),
		w: num(),
		h: num(),
		text: opt(str()),
		geo: opt(oneOf(GEOS)),
		color,
		fill: opt(oneOf(["none", "semi", "solid"] as const)),
	}),
	obj({ kind: lit("text"), x: num(), y: num(), text: str(), color }),
	obj({ kind: lit("frame"), x: num(), y: num(), w: num(), h: num(), name: str() }),
]);

const recordOf = (peer: CanvasPeer, requested: Static<typeof item>): TLRecord => {
	const frame = requested.kind === "frame" ? undefined : frameAt(peer, requested.x, requested.y);
	const at = peer.placement(frame?.id);
	const text = "text" in requested && requested.text != null ? { text: modelText(requested.text) } : {};
	const shape = { ...requested, ...text, x: requested.x - (frame?.x ?? 0), y: requested.y - (frame?.y ?? 0) } as typeof requested;

	switch (shape.kind) {
		case "note":
			return noteRecord(at, shape);
		case "box":
			return boxRecord(at, shape);
		case "text":
			return textRecord(at, shape);
		case "frame":
			return frameRecord(at, shape);
	}
};

export const createTool = (peerOf: PeerOf) =>
	defineTool({
		name: "create",
		description:
			"Create shapes on the canvas, one after another, moving your cursor to each so people can follow. Positions are page coordinates of the top-left corner. Kinds: note (a 200x200 sticky note), box (a geometric shape with an optional label), text (free text) and frame (a titled area; a shape created over a frame goes inside it, so create the frame first). Returns the id of each new shape, in order.",
		parameters: obj({ shapes: arr(item, { minItems: 1 }) }),
		executionMode: "sequential",
		execute: async ({ shapes }, api, context) => {
			const peer = await peerOf(api, context);

			const ids: string[] = [];

			for (const shape of shapes) {
				await peer.pointAt(shape.x, shape.y);

				const record = recordOf(peer, shape);

				peer.put([record]);
				ids.push(record.id);
			}

			return withOverlaps(peer, ids, `Created ${ids.join(", ")}`);
		},
	});
