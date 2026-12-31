import {
	type AuthToken,
	type ClientId,
	type ClientInfo,
	OttWebsocketError,
} from "ott-common/models/types.js";
import {
	type ClientMessage,
	ClientMessageSchema,
	type ServerMessage,
} from "ott-common/models/messages.js";
import type WebSocket from "ws";
import { type SessionInfo, setSessionInfo } from "./auth/tokens.js";
import { v4 as uuidv4 } from "uuid";
import EventEmitter from "node:events";
import { getLogger } from "./logger.js";
import { getSessionInfo } from "./auth/tokens.js";
import type { BalancerConnection } from "./balancer.js";
import { intoResult } from "ott-common/result.js";
import { replacer } from "ott-common/serialize.js";
import { Counter } from "prom-client";
import { conf } from "./ott-config.js";

const log = getLogger("client");

export type ClientEvents = "auth" | "message" | "disconnect";
export type ClientEventHandlers<E> = E extends "auth"
	? (client: Client, token: AuthToken, session: SessionInfo) => void
	: E extends "message"
		? (client: Client, msg: ClientMessage) => void
		: E extends "disconnect"
			? (client: Client) => void
			: never;

export enum ClientJoinStatus {
	WaitingForAuth,
	Joined,
}

/**
 * A client that is connected to the server.
 */
export abstract class Client {
	id: ClientId;
	room: string;
	token: AuthToken | null = null;
	session?: SessionInfo;
	joinStatus: ClientJoinStatus = ClientJoinStatus.WaitingForAuth;

	private bus: EventEmitter;

	constructor(room: string) {
		this.id = uuidv4();
		this.room = room;
		this.bus = new EventEmitter();
	}

	abstract get clientType(): string;

	on<E extends ClientEvents>(event: E, handler: ClientEventHandlers<E>) {
		this.bus.on(event, handler);
	}

	emit<E extends ClientEvents>(event: E, ...args: Parameters<ClientEventHandlers<E>>) {
		this.bus.emit(event, ...args);
	}

	async saveSession(): Promise<void> {
		if (!this.token) {
			throw new Error("Client has not authenticated yet");
		}
		if (!this.session) {
			throw new Error("Client has no session");
		}
		await setSessionInfo(this.token, this.session);
	}

	public async auth(token: AuthToken): Promise<void> {
		if (!token) {
			log.warn("Client sent empty auth token, kicking");
			this.kick(OttWebsocketError.MISSING_TOKEN);
			return;
		}
		this.token = token;
		try {
			this.session = await getSessionInfo(this.token);
		} catch (err) {
			log.warn(`Client sent invalid auth token, kicking: ${err}`);
			this.kick(OttWebsocketError.MISSING_TOKEN);
			return;
		}
		if (this.kickIfAnonymousDisallowed()) {
			return;
		}
		this.joinStatus = ClientJoinStatus.Joined;
		this.emit("auth", this, this.token, this.session);
	}

	/**
	 * Kick the client if it is not logged in and the server requires users to be.
	 * @returns true if the client was kicked
	 */
	kickIfAnonymousDisallowed(): boolean {
		if (conf.get("users.allow_anonymous") || this.session?.isLoggedIn) {
			return false;
		}
		log.info(`Client ${this.id} is not logged in, kicking`);
		// The socket can still deliver messages until it finishes closing. Without a token, they are rejected.
		this.token = null;
		this.kick(OttWebsocketError.MISSING_TOKEN);
		return true;
	}

	send(msg: ServerMessage) {
		this.sendRaw(JSON.stringify(msg, replacer));
	}

	abstract sendRaw(msg: string): void;
	abstract kick(code: number): void;

	getClientInfo(): ClientInfo {
		if (!this.session) {
			log.warn("Client has no session, client info will be incomplete");
			return {
				id: this.id,
			};
		}
		if (this.session.isLoggedIn) {
			return {
				id: this.id,
				user_id: this.session.user_id,
			};
		} else {
			return {
				id: this.id,
				username: this.session.username,
			};
		}
	}
}

/**
 * A client that is connected directly to the server.
 */
export class DirectClient extends Client {
	socket: WebSocket;

	constructor(room: string, socket: WebSocket) {
		super(room);
		this.socket = socket;

		this.socket.on("message", this.onData.bind(this));
		this.socket.on("ping", this.onPing.bind(this));
		this.socket.on("close", this.onClose.bind(this));
		this.socket.on("error", this.onError.bind(this));
	}

	get clientType() {
		return "direct";
	}

	onData(data: WebSocket.Data) {
		const json = intoResult<unknown>(() => JSON.parse(data.toString()));
		if (!json.ok) {
			log.warn(`Invalid JSON from client ${this.id}`);
			return;
		}
		const result = ClientMessageSchema.safeParse(json.value);
		if (!result.success) {
			log.warn(`Invalid message from client ${this.id}`);
			if (result.error.issues.some(issue => issue.path[0] === "token")) {
				this.kick(OttWebsocketError.MISSING_TOKEN);
			}
			return;
		}
		const msg = result.data;
		if (msg.action === "auth") {
			this.auth(msg.token);
			return;
		}
		this.emit("message", this, msg);
	}

	onPing() {
		this.socket.pong();
	}

	onClose() {
		this.emit("disconnect", this);
	}

	onError(err: Error) {
		log.error(`Error on socket for client ${this.id}: ${err}`);
	}

	sendRaw(msg: string) {
		this.socket.send(msg);
	}

	kick(code: number) {
		this.socket.close(code);
		counterWebsocketCloseCodes.inc({ code: OttWebsocketError[code] ?? String(code) });
	}

	ping() {
		this.socket.ping();
	}
}

/**
 * A client that is connected from a load balancer.
 */
export class BalancerClient extends Client {
	conn: BalancerConnection;

	constructor(room: string, clientId: ClientId, conn: BalancerConnection) {
		super(room);
		this.id = clientId;
		this.conn = conn;
	}

	get clientType() {
		return "balancer.js";
	}

	leave() {
		this.emit("disconnect", this);
	}

	receiveMessage(msg: ClientMessage) {
		this.emit("message", this, msg);
	}

	send(msg: ServerMessage) {
		this.conn.send({
			type: "room_msg",
			payload: {
				room: this.room,
				client_id: this.id,
				payload: msg,
			},
		});
	}

	sendRaw(msg: string) {
		throw new Error("Not implemented");
	}

	kick(code: number) {
		this.conn.send({
			type: "kick",
			payload: {
				client_id: this.id,
				reason: code,
			},
		});
		counterWebsocketCloseCodes.inc({ code: OttWebsocketError[code] ?? String(code) });
		this.leave();
	}
}

const counterWebsocketCloseCodes = new Counter({
	name: "ott_websocket_kick_close_codes",
	help: "Count of websocket close codes",
	labelNames: ["code"],
});
