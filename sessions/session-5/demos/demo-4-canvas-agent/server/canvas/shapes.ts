import { createBindingId, createShapeId, toRichText } from "@tldraw/tlschema";
import type { TLArrowBinding, TLArrowShape, TLDefaultColorStyle, TLGeoShapeGeoStyle, TLParentId, TLRecord, TLShape } from "@tldraw/tlschema";
import type { IndexKey } from "@tldraw/utils";

// Records the agent writes to the room. The room validates every one against the schema, so each factory fills every
// prop the shape needs, with the values tldraw's own tools would use.

// x and y of a shape inside a frame are relative to the frame
export type Placement = { parentId: TLParentId; index: IndexKey; by: string };

const base = (type: string, x: number, y: number, { parentId, index, by }: Placement) => ({
	id: createShapeId(),
	typeName: "shape" as const,
	type,
	x,
	y,
	rotation: 0,
	index,
	parentId,
	isLocked: false,
	opacity: 1,
	meta: { createdBy: by },
});

const textStyle = { size: "m", font: "draw" } as const;

export const noteRecord = (at: Placement, { x, y, text, color = "yellow" }: { x: number; y: number; text: string; color?: TLDefaultColorStyle }): TLRecord =>
	({
		...base("note", x, y, at),
		props: {
			...textStyle,
			color,
			labelColor: "black",
			fontSizeAdjustment: 1,
			align: "middle",
			verticalAlign: "middle",
			growY: 0,
			url: "",
			richText: toRichText(text),
			scale: 1,
			textLastEditedBy: null,
		},
	}) as TLShape;

export const boxRecord = (
	at: Placement,
	{
		x,
		y,
		w,
		h,
		text = "",
		geo = "rectangle",
		color = "black",
		fill = "none",
	}: { x: number; y: number; w: number; h: number; text?: string; geo?: TLGeoShapeGeoStyle; color?: TLDefaultColorStyle; fill?: "none" | "semi" | "solid" },
): TLRecord =>
	({
		...base("geo", x, y, at),
		props: {
			...textStyle,
			geo,
			dash: "draw",
			url: "",
			w,
			h,
			growY: 0,
			scale: 1,
			flipX: false,
			flipY: false,
			labelColor: "black",
			color,
			fill,
			align: "middle",
			verticalAlign: "middle",
			richText: toRichText(text),
		},
	}) as TLShape;

export const textRecord = (at: Placement, { x, y, text, color = "black" }: { x: number; y: number; text: string; color?: TLDefaultColorStyle }): TLRecord =>
	({
		...base("text", x, y, at),
		props: { ...textStyle, color, textAlign: "start", w: 8, richText: toRichText(text), scale: 1, autoSize: true },
	}) as TLShape;

export const frameRecord = (at: Placement, { x, y, w, h, name }: { x: number; y: number; w: number; h: number; name: string }): TLRecord =>
	({ ...base("frame", x, y, at), props: { w, h, name, color: "black" } }) as TLShape;

// An arrow bound at both ends follows the shapes when anyone moves them; tldraw redraws it from the bindings
export const arrowRecords = (
	at: Placement,
	{
		from,
		to,
		text = "",
		color = "black",
		bend = 0,
		labelPosition = 0.5,
	}: {
		from: { id: TLShape["id"]; x: number; y: number };
		to: { id: TLShape["id"]; x: number; y: number };
		text?: string;
		color?: TLDefaultColorStyle;
		bend?: number;
		labelPosition?: number;
	},
): TLRecord[] => {
	const arrow = {
		...base("arrow", from.x, from.y, at),
		props: {
			...textStyle,
			kind: "arc",
			labelColor: "black",
			color,
			fill: "none",
			dash: "draw",
			arrowheadStart: "none",
			arrowheadEnd: "arrow",
			start: { x: 0, y: 0 },
			end: { x: to.x - from.x, y: to.y - from.y },
			bend,
			richText: toRichText(text),
			labelPosition,
			scale: 1,
			elbowMidPoint: 0.5,
		},
	} as TLArrowShape;

	const binding = (terminal: "start" | "end", toId: TLShape["id"]) =>
		({
			id: createBindingId(),
			typeName: "binding",
			type: "arrow",
			fromId: arrow.id,
			toId,
			meta: {},
			props: { terminal, normalizedAnchor: { x: 0.5, y: 0.5 }, isExact: false, isPrecise: false, snap: "none" },
		}) as TLArrowBinding;

	return [arrow, binding("start", from.id), binding("end", to.id)];
};
