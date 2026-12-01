import type { CanvasPeer } from "../../canvas/peer.ts";

// The innermost frame under a point: a shape drawn there goes inside it, as tldraw does when a person draws there, so it
// moves with the frame and counts as part of the frame's activity
export const frameAt = (peer: CanvasPeer, x: number, y: number) =>
	peer
		.shapes()
		.filter((shape) => shape.type === "frame" && x >= shape.x && x < shape.x + shape.w && y >= shape.y && y < shape.y + shape.h)
		.sort((a, b) => a.w * a.h - b.w * b.h)[0];
