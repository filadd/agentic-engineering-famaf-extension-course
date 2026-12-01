import type { ShapeView } from "../canvas/peer.ts";
import { describeShape } from "../agent/tools/describe.ts";
import type { WorkerInfo } from "../agent/startAgent.ts";

export type ChatMessage = { name: string; message: string; at: { id: string; kind: string; text: string }[]; point: { x: number; y: number } };

const someone = (name: string) => (name.trim() === "" ? "Someone" : name);

const underCursor = (at: ChatMessage["at"]) =>
	at.length === 0
		? "Nothing is under their cursor."
		: `Under their cursor: ${at.map(({ id, kind, text }) => (text === "" ? `${id} (${kind})` : `${id} (${kind}: ${JSON.stringify(text)})`)).join(", ")}`;

export const chatRequest = ({ name, message, at, point }: ChatMessage, toWorker: boolean) =>
	[`${someone(name)} wrote ${toWorker ? "to you " : ""}in their cursor chat at (${point.x}, ${point.y}):`, JSON.stringify(message), underCursor(at)].join("\n");

export const shapeRequest = (shape: ShapeView, author: string, toWorker: boolean) =>
	[`${someone(author)} wrote ${toWorker ? "to you" : "to the agent"} in a shape on the canvas:`, describeShape(shape)].join("\n");

export const activityMessage = ({ watch }: WorkerInfo, what: string, shape: ShapeView) =>
	[`[activity in your frame ${watch?.frameId}] ${what}:`, describeShape(shape), `Your watch's instruction: ${watch?.instruction}`].join("\n");
