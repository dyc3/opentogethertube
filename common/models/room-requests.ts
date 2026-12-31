import { z } from "zod";
import { Grants } from "../permissions.js";
import { type AuthToken, type ClientId, PlayerStatus, Role } from "./types.js";
import {
	QueueItemExtrasSchema,
	QueueItemSchema,
	RoomSettingsSchema,
	RoomUserInfoSchema,
	VideoAddSchema,
	VideoIdSchema,
} from "./zod-schemas.js";

/**
 * Provides a user's authorization for a room request. This is NOT safe to send to the client.
 */
export interface RoomRequestAuthorization {
	token: AuthToken;
	clientId?: ClientId;
}

/** Server-side context for an authorized request. May contain the user's token. */
export interface RoomRequestContext {
	username: string;
	role: Role;
	/** Identifies the WebSocket connection when the user is in the room. */
	clientId?: ClientId;
	auth?: RoomRequestAuthorization;
}

export enum RoomRequestType {
	JoinRequest,
	LeaveRequest,
	PlaybackRequest,
	SkipRequest,
	SeekRequest,
	AddRequest,
	RemoveRequest,
	OrderRequest,
	VoteRequest,
	PromoteRequest,
	UpdateUser,
	ChatRequest,
	UndoRequest,
	ApplySettingsRequest,
	PlayNowRequest,
	ShuffleRequest,
	PlaybackSpeedRequest,
	RestoreQueueRequest,
	KickRequest,
	UpdateQueueItemRequest,
}

export interface RoomRequestBase {
	type: RoomRequestType;
}

const ClientInfoSchema = z.object({
	id: z.string(),
	username: z.string().optional(),
	user_id: z.number().int().optional(),
	status: z.nativeEnum(PlayerStatus).optional(),
});

const QueueIndexSchema = z.number().int().nonnegative();

const JoinRequestSchema = z.object({
	type: z.literal(RoomRequestType.JoinRequest),
	info: ClientInfoSchema,
});
export type JoinRequest = z.infer<typeof JoinRequestSchema>;

const LeaveRequestSchema = z.object({ type: z.literal(RoomRequestType.LeaveRequest) });
export type LeaveRequest = z.infer<typeof LeaveRequestSchema>;

const UpdateUserSchema = z.object({
	type: z.literal(RoomRequestType.UpdateUser),
	info: ClientInfoSchema,
});
export type UpdateUser = z.infer<typeof UpdateUserSchema>;

const PromoteRequestSchema = z.object({
	type: z.literal(RoomRequestType.PromoteRequest),
	targetClientId: z.string(),
	role: z.nativeEnum(Role),
});
export type PromoteRequest = z.infer<typeof PromoteRequestSchema>;

const KickRequestSchema = z.object({
	type: z.literal(RoomRequestType.KickRequest),
	clientId: z.string(),
});
export type KickRequest = z.infer<typeof KickRequestSchema>;

const ChatRequestSchema = z.object({
	type: z.literal(RoomRequestType.ChatRequest),
	text: z.string(),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

const ApplySettingsRequestSchema = z.object({
	type: z.literal(RoomRequestType.ApplySettingsRequest),
	settings: RoomSettingsSchema.extend({
		grants: RoomSettingsSchema.shape.grants
			.unwrap()
			.transform(entries => new Grants(entries))
			.optional(),
	}),
});
export type ApplySettingsRequest = z.infer<typeof ApplySettingsRequestSchema>;

const PlaybackRequestSchema = z.object({
	type: z.literal(RoomRequestType.PlaybackRequest),
	state: z.boolean(),
});
export type PlaybackRequest = z.infer<typeof PlaybackRequestSchema>;

const PlaybackSpeedRequestSchema = z.object({
	type: z.literal(RoomRequestType.PlaybackSpeedRequest),
	speed: z.number().finite().positive(),
});
export type PlaybackSpeedRequest = z.infer<typeof PlaybackSpeedRequestSchema>;

const SeekRequestSchema = z.object({
	type: z.literal(RoomRequestType.SeekRequest),
	value: z.number().finite().nonnegative(),
});
export type SeekRequest = z.infer<typeof SeekRequestSchema>;

const SkipRequestSchema = z.object({ type: z.literal(RoomRequestType.SkipRequest) });
export type SkipRequest = z.infer<typeof SkipRequestSchema>;

const PlayNowRequestSchema = z.object({
	type: z.literal(RoomRequestType.PlayNowRequest),
	video: VideoAddSchema,
});
export type PlayNowRequest = z.infer<typeof PlayNowRequestSchema>;

const AddRequestSchema = z
	.object({
		type: z.literal(RoomRequestType.AddRequest),
		video: VideoAddSchema.optional(),
		videos: z.array(VideoAddSchema).min(1).optional(),
		url: z.string().url().optional(),
	})
	.refine(
		({ video, videos, url }) =>
			video !== undefined || videos !== undefined || url !== undefined,
		"Expected a video, videos or a URL",
	);
export type AddRequest = z.infer<typeof AddRequestSchema>;

const RemoveRequestSchema = z.object({
	type: z.literal(RoomRequestType.RemoveRequest),
	video: VideoIdSchema,
});
export type RemoveRequest = z.infer<typeof RemoveRequestSchema>;

const UpdateQueueItemRequestSchema = z.object({
	type: z.literal(RoomRequestType.UpdateQueueItemRequest),
	video: VideoIdSchema,
	update: QueueItemExtrasSchema,
});
export type UpdateQueueItemRequest = z.infer<typeof UpdateQueueItemRequestSchema>;

const OrderRequestSchema = z.object({
	type: z.literal(RoomRequestType.OrderRequest),
	fromIdx: QueueIndexSchema,
	toIdx: QueueIndexSchema,
});
export type OrderRequest = z.infer<typeof OrderRequestSchema>;

const VoteRequestSchema = z.object({
	type: z.literal(RoomRequestType.VoteRequest),
	video: VideoIdSchema,
	add: z.boolean(),
});
export type VoteRequest = z.infer<typeof VoteRequestSchema>;

const ShuffleRequestSchema = z.object({ type: z.literal(RoomRequestType.ShuffleRequest) });
export type ShuffleRequest = z.infer<typeof ShuffleRequestSchema>;

const RestoreQueueRequestSchema = z.object({
	type: z.literal(RoomRequestType.RestoreQueueRequest),
	discard: z.boolean().optional(),
});
export type RestoreQueueRequest = z.infer<typeof RestoreQueueRequestSchema>;

// Only the connection manager can issue these requests.
const InternalRoomRequestSchema = z.discriminatedUnion("type", [
	JoinRequestSchema,
	LeaveRequestSchema,
	UpdateUserSchema,
]);

const ClientEventRequestSchema = z.union([
	z.discriminatedUnion("type", [
		PromoteRequestSchema,
		KickRequestSchema,
		ChatRequestSchema,
		ApplySettingsRequestSchema,
		PlaybackRequestSchema,
		PlaybackSpeedRequestSchema,
		SeekRequestSchema,
		SkipRequestSchema,
		PlayNowRequestSchema,
		RemoveRequestSchema,
		UpdateQueueItemRequestSchema,
		OrderRequestSchema,
		VoteRequestSchema,
		ShuffleRequestSchema,
		RestoreQueueRequestSchema,
	]),
	// In Zod 3, a refined object cannot be a discriminated union option.
	AddRequestSchema,
]);

// An undo request cannot target another undo.
const UndoTargetSchema = z.object({
	action: z.literal("event"),
	request: z.union([ClientEventRequestSchema, InternalRoomRequestSchema]),
	user: RoomUserInfoSchema.pick({ name: true, isLoggedIn: true }),
	additional: z.object({
		video: QueueItemSchema.optional(),
		videos: z.array(QueueItemSchema).optional(),
		prevPosition: z.number().finite().optional(),
		queueIdx: QueueIndexSchema.optional(),
		user: RoomUserInfoSchema.optional(),
	}),
});

const UndoRequestSchema = z.object({
	type: z.literal(RoomRequestType.UndoRequest),
	event: UndoTargetSchema,
});
export type UndoRequest = z.infer<typeof UndoRequestSchema>;

export const ClientRoomRequestSchema = z.union([ClientEventRequestSchema, UndoRequestSchema]);
export const RoomRequestSchema = z.union([ClientRoomRequestSchema, InternalRoomRequestSchema]);
export type RoomRequest = z.infer<typeof RoomRequestSchema>;

export const ServerMessageEventSchema = UndoTargetSchema.extend({ request: RoomRequestSchema });
export type ServerMessageEvent = z.infer<typeof ServerMessageEventSchema>;
