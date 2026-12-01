import type { Person, ShapeView } from "../../canvas/peer.ts";

// One line per shape, short enough for the model to read a busy canvas: id, type, box, colour and text
export const describeShape = ({ id, type, text, x, y, w, h, color, frame, from, to, createdBy }: ShapeView) =>
	[
		`${id} ${type}`,
		type === "arrow" ? `from ${from ?? "?"} to ${to ?? "?"}` : `at (${x}, ${y}) size ${Math.round(w)}x${Math.round(h)}`,
		color == null ? "" : color,
		frame == null ? "" : `in ${frame}`,
		createdBy == null ? "" : `by ${createdBy}`,
		text === "" ? "" : JSON.stringify(text),
	]
		.filter((part) => part !== "")
		.join(" · ");

export const describePerson = ({ name, cursor, chatMessage, selected }: Person) =>
	[
		name === "" ? "(no name)" : name,
		cursor == null ? "" : `cursor at (${cursor.x}, ${cursor.y})`,
		chatMessage === "" ? "" : `chatting ${JSON.stringify(chatMessage)}`,
		selected.length === 0 ? "" : `selected ${selected.join(", ")}`,
	]
		.filter((part) => part !== "")
		.join(" · ");
