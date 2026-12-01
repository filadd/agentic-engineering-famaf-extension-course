import type { ShapeView } from "./peer.ts";

// Less than this is two shapes touching, not overlapping
const SLACK = 4;

const label = ({ id, type, text }: ShapeView) =>
	text === "" ? `${id} (${type})` : `${id} (${type} ${JSON.stringify(text.length > 30 ? `${text.slice(0, 30)}…` : text)})`;

const intersect = (a: ShapeView, b: ShapeView) => a.x + SLACK < b.x + b.w && b.x + SLACK < a.x + a.w && a.y + SLACK < b.y + b.h && b.y + SLACK < a.y + a.h;

const inside = (inner: ShapeView, outer: ShapeView) =>
	inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

// Shapes that cover each other, and shapes that cross a frame's edge, as lines the model can act on. Measuring this on
// the canvas's records is exact where a screenshot leaves it to the model's eye. With ids, only the problems that involve
// those shapes
export const overlaps = (shapes: ShapeView[], ids?: Set<string>) => {
	const solid = shapes.filter(({ type }) => type !== "arrow" && type !== "frame");
	const frames = shapes.filter(({ type }) => type === "frame");
	const involved = (...pair: ShapeView[]) => ids == null || pair.some(({ id }) => ids.has(id));
	const lines: string[] = [];

	solid.forEach((a, index) =>
		solid
			.slice(index + 1)
			.filter((b) => involved(a, b) && intersect(a, b))
			.forEach((b) => lines.push(`${label(a)} overlaps ${label(b)}`)),
	);

	frames.forEach((frame) =>
		solid
			.filter((shape) => involved(shape, frame) && intersect(shape, frame) && !inside(shape, frame))
			.forEach((shape) => lines.push(`${label(shape)} crosses the edge of frame ${label(frame)}`)),
	);

	return lines;
};
