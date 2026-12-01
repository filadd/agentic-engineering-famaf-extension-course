import type { TLShape, TLShapeId } from "@tldraw/tlschema";

import type { AgentPeers } from "../canvas/agentPeers.ts";
import type { CanvasPeer, ShapeView } from "../canvas/peer.ts";
import type { Agents, WorkerInfo } from "../agent/startAgent.ts";
import { mentionsAgent } from "./mentionsAgent.ts";
import { activityMessage, chatRequest, shapeRequest } from "./requests.ts";
import type { ChatMessage } from "./requests.ts";
import type { trackActivity } from "./trackActivity.ts";

// A move or a paste ends no editing, so it is reported once the shape has rested this long
const SETTLE_MS = 3000;

type Options = { peer: CanvasPeer; peers: AgentPeers; agents: Agents; activity: ReturnType<typeof trackActivity> };
type Point = { x: number; y: number };

const addressedTo = (text: string, workers: WorkerInfo[]) =>
	workers.find(({ name }) => new RegExp(`(^|[^\\p{L}\\p{N}])@${name}(?![\\p{L}\\p{N}-])`, "iu").test(text));

const contains = (frame: ShapeView | undefined, { x, y }: Point) =>
	frame != null && x >= frame.x && x <= frame.x + frame.w && y >= frame.y && y <= frame.y + frame.h;

// Decides who hears about each thing people do: "@<name>" goes to that worker, any chat message and any "@agent" inside
// a watched frame to the worker that watches it, any other "@agent" to the coordinator, and a finished or moved shape
// inside a watched frame to its worker as activity
export const createDispatcher = ({ peer, peers, agents, activity }: Options) => {
	const pending = new Map<string, number>();
	// What each worker last heard about each shape, so a move detected after a finished edit, or an edit left without
	// changes, is not reported twice
	const reported = new Map<TLShapeId, string>();
	const stateOf = ({ text, x, y, frame }: ShapeView) => JSON.stringify([text, x, y, frame]);
	const timers = new Map<TLShapeId, { timer: ReturnType<typeof setTimeout>; parent: string }>();

	const view = (id: string) => peer.shapes().find((shape) => shape.id === id);
	const watching = (workers: WorkerInfo[], shape: ShapeView | undefined) =>
		shape == null ? undefined : workers.find(({ watch }) => watch != null && (shape.frame === watch.frameId || shape.id === watch.frameId));

	// The agent that gets a request glances at it as it arrives, unless it is busy with an earlier one
	const request = async (worker: WorkerInfo | undefined, text: string, point: Point) => {
		const key = worker?.name ?? "coordinator";
		const agent = worker == null ? peer : await peers.worker(String(worker.conversationId), worker.name);

		if ((pending.get(key) ?? 0) === 0) {
			void agent.pointAt(point.x, point.y).then(() => agent.say("👀"));
		}

		pending.set(key, (pending.get(key) ?? 0) + 1);

		try {
			await (worker == null ? agents.ask(`${text}\n\n${activity.digest()}`) : agents.tell(worker, text));
		} catch (error) {
			console.error(`[${key}] the request failed`, error);
		} finally {
			pending.set(key, pending.get(key)! - 1);
		}
	};

	const report = (worker: WorkerInfo, what: string, shape: ShapeView) => {
		reported.set(shape.id, stateOf(shape));
		void agents.tell(worker, activityMessage(worker, what, shape)).catch((error) => console.error(`[${worker.name}] the activity failed`, error));
	};

	// Every chat message written inside a watched frame reaches its worker, with or without a mention: the frame is
	// where people talk about its activity
	const chat = async (message: ChatMessage) => {
		const workers = await agents.workers();
		const worker = addressedTo(message.message, workers) ?? workers.find(({ watch }) => watch != null && contains(view(watch.frameId), message.point));

		if (worker == null && !mentionsAgent(message.message)) {
			return;
		}

		await request(worker, chatRequest(message, worker != null), message.point);
	};

	const edited = async (shapeId: TLShapeId, name: string) => {
		const shape = view(shapeId);
		const record = peer.shape(shapeId);

		if (shape == null || record == null) {
			return;
		}

		const workers = await agents.workers();
		const named = addressedTo(shape.text, workers);
		const owner = watching(workers, shape);

		if (named != null || mentionsAgent(shape.text)) {
			// The text that was answered is kept in the shape, so leaving it again or a restart does not ask twice
			if ((record.meta as { agentHandled?: string }).agentHandled === shape.text) {
				return;
			}

			peer.put([{ ...record, meta: { ...record.meta, agentHandled: shape.text } } as TLShape]);
			await request(named ?? owner, shapeRequest(shape, name, (named ?? owner) != null), { x: shape.x + shape.w, y: shape.y });

			return;
		}

		if (owner != null && shape.text !== "" && reported.get(shape.id) !== stateOf(shape)) {
			report(owner, `${name.trim() === "" ? "Someone" : name} finished writing a shape`, shape);
		}
	};

	// Moves, pastes and shapes dropped into or out of a frame: reported to the frame's worker once they rest
	const settle = async (id: TLShapeId, parent: string) => {
		timers.delete(id);

		const shape = view(id);
		const workers = await agents.workers();
		const owner = watching(workers, shape) ?? workers.find(({ watch }) => watch?.frameId === parent);

		// Moving or resizing the watched frame itself is the people making room, not activity for the worker to tidy up
		if (shape != null && owner != null && shape.id !== owner.watch?.frameId && reported.get(shape.id) !== stateOf(shape)) {
			report(
				owner,
				shape.frame === owner.watch?.frameId
					? parent === shape.frame
						? "Someone moved a shape"
						: "Someone put a shape in your frame"
					: "Someone took a shape out of your frame",
				shape,
			);
		}
	};

	const watchMove = (shape: TLShape, previousParent: string) => {
		// A shape that moves again before it rests keeps the frame it started in
		const parent = timers.get(shape.id)?.parent ?? previousParent;

		clearTimeout(timers.get(shape.id)?.timer);
		timers.set(shape.id, { timer: setTimeout(() => void settle(shape.id, parent), SETTLE_MS), parent });
	};

	peer.store.listen(
		({ changes }) => {
			// A shape added with its text already in place, as a paste or a duplicate; a new empty one is reported when its
			// editing ends
			Object.values(changes.added)
				.filter((record): record is TLShape => record.typeName === "shape" && !peer.isAgentWrite(record) && view(record.id)?.text !== "")
				.forEach((shape) => watchMove(shape, shape.parentId));

			Object.values(changes.updated)
				.filter(([previous, next]) => {
					const [before, after] = [previous as TLShape, next as TLShape];

					return (
						after.typeName === "shape" && !peer.isAgentWrite(after) && (before.x !== after.x || before.y !== after.y || before.parentId !== after.parentId)
					);
				})
				.forEach(([previous, next]) => watchMove(next as TLShape, (previous as TLShape).parentId));
		},
		{ source: "remote", scope: "document" },
	);

	return { chat, edited };
};
