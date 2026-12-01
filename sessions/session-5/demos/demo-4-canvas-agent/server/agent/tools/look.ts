import { defineTool } from "@earendil-works/pi-durable";
import { num, obj, opt } from "@earendil-works/pi-schema";

import type { PeerOf } from "./peerOf.ts";
import { overlaps } from "../../canvas/overlaps.ts";
import { describePerson, describeShape } from "./describe.ts";
import { textResult } from "./textResult.ts";

export const lookTool = (peerOf: PeerOf) =>
	defineTool({
		name: "look",
		description:
			"List the shapes on the canvas (id, type, position, size, colour, text), the shapes that overlap or cross a frame's edge, and the people connected with their cursors. Pass a region to list only the shapes that touch it. Coordinates are page units: x grows to the right, y grows down.",
		parameters: obj({ x: opt(num()), y: opt(num()), w: opt(num()), h: opt(num()) }),
		replay: "safe",
		execute: async ({ x, y, w, h }, api, context) => {
			const peer = await peerOf(api, context);

			const region = x == null || y == null || w == null || h == null ? null : { x, y, w, h };
			const shapes = peer
				.shapes()
				.filter(
					(shape) =>
						region == null || (shape.x < region.x + region.w && shape.x + shape.w > region.x && shape.y < region.y + region.h && shape.y + shape.h > region.y),
				);
			const people = peer.people().filter((person) => person.name !== peer.name);

			const problems = overlaps(shapes);

			return textResult(
				[
					`Shapes (${shapes.length}):`,
					...shapes.map(describeShape),
					"",
					problems.length === 0 ? "No shapes overlap." : `Layout problems (${problems.length}):`,
					...problems.map((line) => `- ${line}`),
					"",
					`People (${people.length}):`,
					...people.map(describePerson),
				].join("\n"),
			);
		},
	});
