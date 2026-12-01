import type { Editor } from "tldraw";

// tldraw keeps which shape a tab is editing inside the tab, so the server cannot see when a person finishes a note. The
// tab tells it: when editing moves away from a shape (a click elsewhere, Escape, another shape), the server gets the
// shape and who edited it, and treats the text as final
export const editingEndNotify = (editor: Editor) => {
	editor.sideEffects.registerAfterChangeHandler("instance_page_state", (previous, next) => {
		if (previous.editingShapeId == null || previous.editingShapeId === next.editingShapeId) {
			return;
		}

		void fetch("/api/edited", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ shapeId: previous.editingShapeId, name: editor.user.getName() }),
		});
	});
};
