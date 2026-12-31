import { z } from "zod";
import { ClientRoomRequestSchema, ServerMessageEventSchema } from "./room-requests.js";
import { PlayerStatus, type RoomUserInfo } from "./types.js";
import {
	CategorySchema,
	QueueItemSchema,
	RoomSettingsSchema,
	RoomUserInfoSchema,
} from "./zod-schemas.js";

export * from "./room-requests.js";

/** @deprecated: should no longer be used */
export interface UserInfo extends RoomUserInfo {
	grants: number;
}

const CloseCodeSchema = z
	.number()
	.int()
	.refine(
		code =>
			(code >= 1000 && code <= 1014 && ![1004, 1005, 1006].includes(code)) ||
			(code >= 3000 && code <= 4999),
	);

const ClientMessageKickMeSchema = z.object({
	action: z.literal("kickme"),
	reason: CloseCodeSchema.optional(),
});
export type ClientMessageKickMe = z.infer<typeof ClientMessageKickMeSchema>;

const ClientMessagePlayerStatusSchema = z.object({
	action: z.literal("status"),
	status: z.nativeEnum(PlayerStatus),
});
export type ClientMessagePlayerStatus = z.infer<typeof ClientMessagePlayerStatusSchema>;

const ClientMessageAuthenticateSchema = z.object({
	action: z.literal("auth"),
	token: z.string().min(1),
});
export type ClientMessageAuthenticate = z.infer<typeof ClientMessageAuthenticateSchema>;

const ClientMessageNotifySchema = z.object({
	action: z.literal("notify"),
	message: z.literal("usernameChanged"),
});
export type ClientMessageNotify = z.infer<typeof ClientMessageNotifySchema>;

const ClientMessageRoomRequestSchema = z.object({
	action: z.literal("req"),
	request: ClientRoomRequestSchema,
});
export type ClientMessageRoomRequest = z.infer<typeof ClientMessageRoomRequestSchema>;

export const ClientMessageSchema = z.discriminatedUnion("action", [
	ClientMessageKickMeSchema,
	ClientMessagePlayerStatusSchema,
	ClientMessageAuthenticateSchema,
	ClientMessageNotifySchema,
	ClientMessageRoomRequestSchema,
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

const SegmentSchema = z.object({
	UUID: z.string(),
	startTime: z.number().finite(),
	endTime: z.number().finite(),
	category: CategorySchema,
	videoDuration: z.number().finite(),
});

export const ServerMessageSyncSchema = RoomSettingsSchema.strip().extend({
	action: z.literal("sync"),
	name: z.string().optional(),
	title: z.string().optional(),
	isTemporary: z.boolean().optional(),
	isPlaying: z.boolean().optional(),
	playbackPosition: z.number().finite().optional(),
	currentSource: QueueItemSchema.nullable().optional(),
	queue: z.array(QueueItemSchema).optional(),
	prevQueue: z.array(QueueItemSchema).nullable().optional(),
	playbackSpeed: z.number().finite().optional(),
	voteCounts: z.array(z.tuple([z.string(), z.number().int()])).optional(),
	hasOwner: z.boolean().optional(),
	votesToSkip: z.array(z.string()).optional(),
	videoSegments: z.array(SegmentSchema).optional(),
});
export type ServerMessageSync = z.infer<typeof ServerMessageSyncSchema>;

const PartialUserInfoSchema = RoomUserInfoSchema.partial().required({ id: true });
export type PartialUserInfo = z.infer<typeof PartialUserInfoSchema>;

const UserInitSchema = z.object({
	kind: z.literal("init"),
	value: z.array(RoomUserInfoSchema),
});

const UserPatchSchema = z.object({
	kind: z.literal("update"),
	value: PartialUserInfoSchema,
});

const UserRemoveSchema = z.object({
	kind: z.literal("remove"),
	value: z.string(),
});

const UserUpdateSchema = z.discriminatedUnion("kind", [
	UserInitSchema,
	UserPatchSchema,
	UserRemoveSchema,
]);
export type UserUpdate = z.infer<typeof UserUpdateSchema>;

// Internal signal to disconnect clients when a room unloads.
const ServerMessageUnloadSchema = z.object({ action: z.literal("unload") });
export type ServerMessageUnload = z.infer<typeof ServerMessageUnloadSchema>;

const ServerMessageChatSchema = z.object({
	action: z.literal("chat"),
	from: RoomUserInfoSchema,
	text: z.string(),
	// Milliseconds since the Unix epoch.
	sentAt: z.number().int(),
});
export type ServerMessageChat = z.infer<typeof ServerMessageChatSchema>;

const ServerMessageEventCustomSchema = z.object({
	action: z.literal("eventcustom"),
	text: z.string(),
	duration: z.number().finite().optional(),
});
export type ServerMessageEventCustom = z.infer<typeof ServerMessageEventCustomSchema>;

const ServerMessageAnnouncementSchema = z.object({
	action: z.literal("announcement"),
	text: z.string(),
});
export type ServerMessageAnnouncement = z.infer<typeof ServerMessageAnnouncementSchema>;

const ServerMessageUserSchema = z.object({ action: z.literal("user"), update: UserUpdateSchema });
export type ServerMessageUser = z.infer<typeof ServerMessageUserSchema>;

const ServerMessageYouSchema = z.object({
	action: z.literal("you"),
	info: z.object({ id: z.string() }),
});
export type ServerMessageYou = z.infer<typeof ServerMessageYouSchema>;

export const ServerMessageSchema = z.discriminatedUnion("action", [
	ServerMessageSyncSchema,
	ServerMessageUnloadSchema,
	ServerMessageChatSchema,
	ServerMessageEventSchema,
	ServerMessageEventCustomSchema,
	ServerMessageAnnouncementSchema,
	ServerMessageUserSchema,
	ServerMessageYouSchema,
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
export type ServerMessageActionType = ServerMessage["action"];
