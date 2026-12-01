import type { TLShapeId } from "@tldraw/tlschema";

import type { CanvasPeer } from "../canvas/peer.ts";
import { describeShape } from "../agent/tools/describe.ts";
import { isPersonEdit } from "./isPersonEdit.ts";

const LISTED = 15;

// What people did on the canvas since the agent's last request, added to the next request so the agent knows what
// changed without having to look at everything again
export const trackActivity = (peer: CanvasPeer) => {
	const added = new Set<TLShapeId>();
	const changed = new Set<TLShapeId>();
	let removed = 0;

	peer.store.listen(
		({ changes }) => {
			Object.values(changes.added)
				.filter((record) => isPersonEdit(undefined, record) && !peer.isAgentWrite(record))
				.forEach(({ id }) => added.add(id as TLShapeId));
			Object.values(changes.updated)
				.filter(([previous, next]) => isPersonEdit(previous, next) && !added.has(next.id as TLShapeId) && !peer.isAgentWrite(next))
				.forEach(([, next]) => changed.add(next.id as TLShapeId));
			// The agents remove only their own shapes, which is not something people did
			removed += Object.values(changes.removed).filter(
				(record) => record.typeName === "shape" && (record as { meta: { createdBy?: string } }).meta.createdBy?.startsWith("Agent") !== true,
			).length;
		},
		{ source: "remote", scope: "document" },
	);

	const digest = () => {
		const views = new Map(peer.shapes().map((view) => [view.id, view]));
		const list = (ids: Set<TLShapeId>) => [...ids].flatMap((id) => (views.has(id) ? [`  ${describeShape(views.get(id)!)}`] : [])).slice(0, LISTED);
		const lines = [
			...(added.size === 0 ? [] : [`Added (${added.size}):`, ...list(added)]),
			...(changed.size === 0 ? [] : [`Changed (${changed.size}):`, ...list(changed)]),
			...(removed === 0 ? [] : [`Removed: ${removed} shapes`]),
		];

		added.clear();
		changed.clear();
		removed = 0;

		return lines.length === 0 ? "No changes by others since your last turn." : ["Changes by others since your last turn:", ...lines].join("\n");
	};

	return { digest };
};
