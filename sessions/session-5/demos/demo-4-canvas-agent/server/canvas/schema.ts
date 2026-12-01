import { createTLSchema } from "@tldraw/tlschema";

// The default shapes only, shared by the room and the agent's peer, which both validate every record against it
export const schema = createTLSchema();
