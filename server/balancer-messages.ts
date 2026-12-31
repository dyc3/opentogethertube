import { z } from "zod";
import { ClientMessageSchema } from "ott-common/models/messages.js";
import type { MsgB2M as GeneratedMsgB2M } from "./generated.js";

const B2MInitSchema = z.object({
	type: z.literal("init"),
	payload: z.object({ id: z.string() }),
});

const B2MLoadSchema = z.object({
	type: z.literal("load"),
	payload: z.object({ room: z.string() }),
});

const B2MUnloadSchema = z.object({
	type: z.literal("unload"),
	payload: z.object({ room: z.string() }),
});

const B2MJoinSchema = z.object({
	type: z.literal("join"),
	payload: z.object({
		room: z.string(),
		client: z.string(),
		token: z.string(),
	}),
});

const B2MLeaveSchema = z.object({
	type: z.literal("leave"),
	payload: z.object({ client: z.string() }),
});

const B2MClientMsgSchema = z.object({
	type: z.literal("client_msg"),
	payload: z.object({
		client_id: z.string(),
		payload: ClientMessageSchema,
	}),
});

export const MsgB2MSchema = z.discriminatedUnion("type", [
	B2MInitSchema,
	B2MLoadSchema,
	B2MUnloadSchema,
	B2MJoinSchema,
	B2MLeaveSchema,
	B2MClientMsgSchema,
]) satisfies z.ZodType<GeneratedMsgB2M, z.ZodTypeDef, unknown>;

export type MsgB2M = z.infer<typeof MsgB2MSchema>;
