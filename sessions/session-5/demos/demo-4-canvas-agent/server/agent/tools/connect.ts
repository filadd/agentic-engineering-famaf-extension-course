import { defineTool } from "@earendil-works/pi-durable";
import { arr, num, obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import type { TLShapeId } from "@tldraw/tlschema";

import type { PeerOf } from "./peerOf.ts";
import { arrowRecords } from "../../canvas/shapes.ts";
import { shapeIdOf } from "./shapeIdOf.ts";
import { COLORS } from "./styles.ts";
import { textResult } from "./textResult.ts";
import { withOverlaps } from "./withOverlaps.ts";

export const connectTool = (peerOf: PeerOf) =>
	defineTool({
		name: "connect",
		description:
			"Draw arrows between the centres of existing shapes, each with an optional short label. The arrows stay attached when anyone moves the shapes. bend curves an arrow, in page units off the straight line (positive curves to the left of the direction it points), to go around a shape or another arrow's label; labelPosition moves its label along it, from 0 at the start to 1 at the end (0.5 by default).",
		parameters: obj({
			arrows: arr(obj({ from: str(), to: str(), label: opt(str()), color: opt(oneOf(COLORS)), bend: opt(num()), labelPosition: opt(num()) }), { minItems: 1 }),
		}),
		executionMode: "sequential",
		execute: async ({ arrows: requested }, api, context) => {
			const arrows = requested.map((arrow) => ({ ...arrow, from: shapeIdOf(arrow.from), to: shapeIdOf(arrow.to) }));
			const peer = await peerOf(api, context);

			const views = new Map(peer.shapes().map((shape) => [shape.id as string, shape]));
			const missing = arrows.flatMap(({ from, to }) => [from, to]).filter((id) => !views.has(id));

			if (missing.length > 0) {
				return textResult(`No shape has the id ${[...new Set(missing)].join(", ")}. Call look to read the ids.`, true);
			}

			const centre = (id: string) => {
				const { x, y, w, h } = views.get(id)!;

				return { id: id as TLShapeId, x: x + w / 2, y: y + h / 2 };
			};

			const ids: string[] = [];

			for (const { from, to, label, color, bend, labelPosition } of arrows) {
				const start = centre(from);
				const end = centre(to);

				await peer.pointAt(start.x, start.y);
				await peer.pointAt(end.x, end.y);

				const records = arrowRecords(peer.placement(), { from: start, to: end, text: label, color, bend, labelPosition });

				peer.put(records);
				ids.push(records[0].id);
			}

			return withOverlaps(peer, ids, `Created arrows ${ids.join(", ")}`);
		},
	});
