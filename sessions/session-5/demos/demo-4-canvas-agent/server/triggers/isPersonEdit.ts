import type { TLRecord, TLShape } from "@tldraw/tlschema";

const visible = ({ x, y, parentId, props }: TLShape) => {
	const { richText, color, name } = props as { richText?: unknown; color?: string; name?: string };

	return JSON.stringify([x, y, parentId, richText, color, name]);
};

// A change a person made by hand: a new shape, or a shape whose text, colour, place or frame changed. The browsers also
// resize the agents' shapes to fit their text, which no one did by hand, so a change of size alone does not count
export const isPersonEdit = (previous: TLRecord | undefined, next: TLRecord) =>
	next.typeName === "shape" && (previous == null || visible(previous as TLShape) !== visible(next as TLShape));
