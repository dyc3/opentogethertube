import { OttWebsocketError, Role } from "ott-common/models/types";
import type { PermissionName } from "ott-common/permissions";
import { msg } from "gt-vue";

// Messages that are looked up by a runtime value. Render them with `useMessages()`.

export const roleMessages: Record<Role, string> = {
	[Role.Administrator]: msg`Administrator`,
	[Role.Moderator]: msg`Moderator`,
	[Role.TrustedUser]: msg`Trusted User`,
	[Role.RegisteredUser]: msg`Registered User`,
	[Role.UnregisteredUser]: msg`Unregistered User`,
	[Role.Owner]: msg`Owner`,
};

export const permissionMessages: Record<PermissionName, string> = {
	"playback.play-pause": msg`Play and pause`,
	"playback.skip": msg`Skip videos`,
	"playback.seek": msg`Seek`,
	"playback.speed": msg`Change playback speed`,
	"manage-queue.add": msg`Add videos to the queue`,
	"manage-queue.remove": msg`Remove videos from the queue`,
	"manage-queue.order": msg`Reorder the queue`,
	"manage-queue.vote": msg`Vote on videos in the queue`,
	"manage-queue.play-now": msg`Play videos immediately`,
	"manage-queue.edit": msg`Edit videos in the queue`,
	chat: msg`Send chat messages`,
	"configure-room.set-title": msg`Change room title`,
	"configure-room.set-description": msg`Change room description`,
	"configure-room.set-visibility": msg`Change room visibility`,
	"configure-room.set-queue-mode": msg`Change queue mode`,
	"configure-room.set-permissions.for-moderator": msg`Change permissions for moderators`,
	"configure-room.set-permissions.for-trusted-users": msg`Change permissions for trusted users`,
	"configure-room.set-permissions.for-all-registered-users": msg`Change permissions for registered users`,
	"configure-room.set-permissions.for-all-unregistered-users": msg`Change permissions for unregistered users`,
	"configure-room.other": msg`Change other room settings`,
	"manage-users.promote-admin": msg`Promote users to administrator`,
	"manage-users.demote-admin": msg`Demote administrators`,
	"manage-users.promote-moderator": msg`Promote users to moderator`,
	"manage-users.demote-moderator": msg`Demote moderators`,
	"manage-users.promote-trusted-user": msg`Promote users to trusted user`,
	"manage-users.demote-trusted-user": msg`Demote trusted users`,
	"manage-users.kick": msg`Kick users`,
};

export const unknownDisconnectReasonMessage = msg`Something happened, but we don't know what. Please report this as a bug.`;

export const disconnectReasonMessages: Partial<Record<OttWebsocketError, string>> = {
	[OttWebsocketError.ROOM_NOT_FOUND]: msg`Room not found.`,
	[OttWebsocketError.ROOM_UNLOADED]: msg`Room was unloaded.`,
	[OttWebsocketError.MISSING_TOKEN]: msg`A token was not provided. Refresh the page and try again. Otherwise, please open an issue on GitHub.`,
	[OttWebsocketError.KICKED]: msg`You were kicked from the room by a user.`,
};

/** Keyed by the `name` of the error returned by the API. */
export const apiErrorMessages: Partial<Record<string, string>> = {
	BadPasswordError: msg`Password does not meet minimum requirements. Must be at least 8 characters long, and contain 2 of the following categories of characters: lowercase letters, uppercase letters, numbers, special characters.`,
	BadApiArgumentException: msg`Bad API Argument. This is likely a bug, please report it.`,
};
