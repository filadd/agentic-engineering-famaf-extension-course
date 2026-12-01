import { useRef } from "react";
import { useSync } from "@tldraw/sync";
import { inlineBase64AssetStore, Tldraw } from "tldraw";
import type { Editor } from "tldraw";
import "tldraw/tldraw.css";

import { ChatCursorOverlayUtil } from "./ChatCursorOverlayUtil";
import { CursorChatBubble } from "./CursorChatBubble";
import { cursorChatNotify } from "./cursorChatNotify";
import { cursorChatShortcut } from "./cursorChatShortcut";
import { editingEndNotify } from "./editingEndNotify";
import { fitAgentShapes } from "./fitAgentShapes";
import { isScreenshotRequest, renderScreenshot } from "./renderScreenshot";

const overlayUtils = [ChatCursorOverlayUtil];
// The DOM cursor layer draws every collaborator's cursor and chat a second time, unwrapped, over ChatCursorOverlayUtil's
const components = { CursorChatBubble, CollaboratorCursor: null };
const SYNC_URI = `${location.origin.replace(/^http/, "ws")}/api/sync`;

const start = (editor: Editor) => {
	// Lets scripts drive the canvas from the browser's console or an automated browser
	Object.assign(window, { editor });

	cursorChatShortcut(editor);
	cursorChatNotify(editor);
	fitAgentShapes(editor);
	editingEndNotify(editor);
};

export const App = () => {
	const editor = useRef<Editor | null>(null);
	const store = useSync({
		uri: SYNC_URI,
		assets: inlineBase64AssetStore,
		// The server asks a tab to draw the canvas when an agent takes a screenshot
		onCustomMessageReceived: (data) => {
			if (editor.current != null && isScreenshotRequest(data)) {
				void renderScreenshot(editor.current, data);
			}
		},
	});

	return (
		<div style={{ position: "fixed", inset: 0 }}>
			<Tldraw
				store={store}
				overlayUtils={overlayUtils}
				components={components}
				onMount={(mounted) => {
					editor.current = mounted;
					start(mounted);
				}}
			/>
		</div>
	);
};
