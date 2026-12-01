import { defineTool } from "@earendil-works/pi-durable";
import { arr, obj, str } from "@earendil-works/pi-schema";
import type { TLShape } from "@tldraw/tlschema";

import type { PeerOf } from "./peerOf.ts";
import { shapeIdOf } from "./shapeIdOf.ts";
import { textResult } from "./textResult.ts";

const byAgent = (shape: TLShape | undefined) => (shape?.meta as { createdBy?: string } | undefined)?.createdBy?.startsWith("Agent") === true;

// The agents may undo their own work, such as an arrow drawn twice, but never remove what people made: a shape a person
// created, or a frame of the agents that holds a person's shape, which would go with it
export const deleteTool = (peerOf: PeerOf) =>
	defineTool({
		name: "delete",
		description:
			"Delete shapes that agents created, to fix your own work: a duplicate, an arrow you no longer need, a shape you will draw again. Arrows attached to a deleted shape are deleted with it. Shapes people created cannot be deleted, nor a frame that holds them.",
		parameters: obj({ ids: arr(str(), { minItems: 1 }) }),
		executionMode: "sequential",
		execute: async ({ ids: requested }, api, context) => {
			const peer = await peerOf(api, context);
			const ids = requested.map(shapeIdOf);
			const shapes = peer.store.allRecords().filter((record): record is TLShape => record.typeName === "shape");
			// A frame's contents go with it, at any depth; tldraw would leave them pointing at a parent that no longer exists
			const inside = (id: string): TLShape[] => shapes.filter((child) => child.parentId === id).flatMap((child) => [child, ...inside(child.id)]);
			const refused = ids.filter((id) => !byAgent(peer.shape(id)) || inside(id).some((child) => !byAgent(child)));

			if (refused.length > 0) {
				return textResult(
					`Not deleted: ${refused.join(", ")} ${refused.length === 1 ? "is" : "are"} missing, a person's shape, or a frame holding a person's shape. Nothing was deleted.`,
					true,
				);
			}

			// An arrow the agents drew to a deleted shape would be left pointing at nothing, so it goes too
			const arrows = peer.store
				.allRecords()
				.filter((record) => record.typeName === "binding" && ids.includes((record as { toId: string }).toId as never))
				.map((binding) => (binding as { fromId: string }).fromId)
				.filter((id) => byAgent(peer.shape(id as never)) && !ids.includes(id as never));
			const removed = [...new Set([...ids, ...ids.flatMap((id) => inside(id).map((child) => child.id)), ...arrows])];
			const first = peer.shapes().find(({ id }) => id === ids[0]);

			if (first != null) {
				await peer.pointAt(first.x + first.w / 2, first.y + first.h / 2);
			}

			peer.remove(removed);

			return textResult(`Deleted ${removed.join(", ")}.`);
		},
	});
