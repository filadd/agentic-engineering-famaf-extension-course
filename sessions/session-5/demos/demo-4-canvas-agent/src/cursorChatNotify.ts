import type { Editor } from "tldraw";

import { labelShapes } from "./shapeLabels";

// A cursor chat message reaches the server once, when the chat closes, instead of on every keystroke. CursorChatBubble
// keeps the message in the record when the chat closes, so the text is read from the record after the change. The
// server hands the messages that mention @agent to the agent, with the shapes under the cursor
export const cursorChatNotify = (editor: Editor) => {
	editor.sideEffects.registerAfterChangeHandler("instance", (previous, next) => {
		if (!previous.isChatting || next.isChatting) {
			return;
		}

		const message = next.chatMessage.trim();

		if (message === "") {
			return;
		}

		const point = editor.inputs.currentPagePoint;

		void fetch("/api/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				name: editor.user.getName(),
				message,
				at: labelShapes(editor, editor.getShapesAtPoint(point, { hitInside: true })),
				point: { x: Math.round(point.x), y: Math.round(point.y) },
			}),
		});
	});
};
