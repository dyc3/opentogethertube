use std::{collections::HashMap, sync::Arc};

use futures_util::stream::FuturesUnordered;
use futures_util::StreamExt;
use ott_balancer_protocol::collector::{BalancerState, MonolithState, RoomState};
use ott_balancer_protocol::monolith::{
    B2MClientMsg, B2MJoin, B2MLeave, B2MUnload, MsgB2M, MsgM2B, RoomMetadata,
};
use ott_balancer_protocol::*;
use serde_json::value::RawValue;
use tokio::sync::RwLock;
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::Message;
use tracing::{debug, error, info, instrument, trace, warn};

use crate::balancer::collector::ClientState;
use crate::client::ClientLink;
use crate::config::BalancerConfig;
use crate::connection::BALANCER_ID;
use crate::monolith::{MonolithSendError, Room};
use crate::room::RoomLocator;
use crate::selection::{MonolithSelection, MonolithSelectionStrategy};
use crate::service::set_connected_monolith_metrics;
use crate::{
    client::{BalancerClient, NewClient},
    messages::*,
    monolith::{BalancerMonolith, NewMonolith},
};

pub struct Balancer {
    pub(crate) ctx: Arc<RwLock<BalancerContext>>,

    new_client_rx:
        tokio::sync::mpsc::Receiver<(NewClient, tokio::sync::oneshot::Sender<ClientLink>)>,
    new_client_tx: tokio::sync::mpsc::Sender<(NewClient, tokio::sync::oneshot::Sender<ClientLink>)>,

    new_monolith_rx: tokio::sync::mpsc::Receiver<(
        NewMonolith,
        tokio::sync::oneshot::Sender<tokio::sync::mpsc::Receiver<SocketMessage>>,
    )>,
    new_monolith_tx: tokio::sync::mpsc::Sender<(
        NewMonolith,
        tokio::sync::oneshot::Sender<tokio::sync::mpsc::Receiver<SocketMessage>>,
    )>,

    monolith_msg_rx: tokio::sync::mpsc::Receiver<Context<MonolithId, SocketMessage>>,
    monolith_msg_tx: tokio::sync::mpsc::Sender<Context<MonolithId, SocketMessage>>,
}

impl Balancer {
    pub fn new(ctx: Arc<RwLock<BalancerContext>>) -> Self {
        let (new_client_tx, new_client_rx) = tokio::sync::mpsc::channel(20);

        let (new_monolith_tx, new_monolith_rx) = tokio::sync::mpsc::channel(20);
        let (monolith_msg_tx, monolith_msg_rx) = tokio::sync::mpsc::channel(100);

        Self {
            ctx,

            new_client_rx,
            new_client_tx,

            new_monolith_rx,
            new_monolith_tx,

            monolith_msg_rx,
            monolith_msg_tx,
        }
    }

    pub fn new_link(&self) -> BalancerLink {
        BalancerLink {
            new_client_tx: self.new_client_tx.clone(),

            new_monolith_tx: self.new_monolith_tx.clone(),
            monolith_msg_tx: self.monolith_msg_tx.clone(),
        }
    }

    pub async fn dispatch_loop(&mut self) {
        let mut tasks = FuturesUnordered::new();
        loop {
            tokio::select! {
                new_client = self.new_client_rx.recv() => {
                    if let Some((new_client, client_link_tx)) = new_client {
                        match join_client(&self.ctx, new_client, client_link_tx).await {
                            Ok(_) => {},
                            Err(err) => error!("failed to join client: {:?}", err)
                        };
                    } else {
                        warn!("new client channel closed")
                    }
                }
                new_monolith = self.new_monolith_rx.recv() => {
                    if let Some((new_monolith, receiver_tx)) = new_monolith {
                        match join_monolith(&self.ctx, new_monolith, receiver_tx).await {
                            Ok(handle) => tasks.push(handle),
                            Err(err) => error!("failed to join monolith: {:?}", err)
                        }
                    } else {
                        warn!("new monolith channel closed")
                    }
                }
                msg = self.monolith_msg_rx.recv() => {
                    if let Some(msg) = msg {
                        let ctx = self.ctx.clone();
                        let handle = tokio::task::Builder::new().name("dispatch monolith message").spawn(async move {
                            let id = *msg.id();
                            match dispatch_monolith_message(ctx, msg).await {
                                Ok(_) => {},
                                Err(err) => error!("failed to dispatch monolith message {}: {:?}", id, err)
                            }
                        });
                        match handle {
                            Ok(handle) => {
                                tasks.push(handle);
                            }
                            Err(err) => {
                                error!("failed to spawn dispatch monolith message task: {:?}", err);
                            }
                        }
                    } else {
                        warn!("monolith message channel closed")
                    }
                }
                // process completed tasks
                Some(task_result) = tasks.next() => {
                    if let Err(err) = task_result {
                        error!("error in task: {:?}", err);
                    }
                }
            }
        }
    }
}

pub fn start_dispatcher(mut balancer: Balancer) -> anyhow::Result<tokio::task::JoinHandle<()>> {
    Ok(tokio::task::Builder::new()
        .name("dispatcher")
        .spawn(async move {
            balancer.dispatch_loop().await;
        })?)
}

#[derive(Clone)]
pub struct BalancerLink {
    new_client_tx: tokio::sync::mpsc::Sender<(NewClient, tokio::sync::oneshot::Sender<ClientLink>)>,

    new_monolith_tx: tokio::sync::mpsc::Sender<(
        NewMonolith,
        tokio::sync::oneshot::Sender<tokio::sync::mpsc::Receiver<SocketMessage>>,
    )>,
    monolith_msg_tx: tokio::sync::mpsc::Sender<Context<MonolithId, SocketMessage>>,
}

impl BalancerLink {
    pub async fn send_client(&self, client: NewClient) -> anyhow::Result<ClientLink> {
        let (receiver_tx, receiver_rx) = tokio::sync::oneshot::channel();
        self.new_client_tx.send((client, receiver_tx)).await?;
        let client_link = receiver_rx.await?;

        Ok(client_link)
    }

    pub async fn send_monolith(
        &self,
        monolith: NewMonolith,
    ) -> anyhow::Result<tokio::sync::mpsc::Receiver<SocketMessage>> {
        let (receiver_tx, receiver_rx) = tokio::sync::oneshot::channel();
        self.new_monolith_tx.send((monolith, receiver_tx)).await?;
        let receiver = receiver_rx.await?;

        Ok(receiver)
    }

    pub async fn send_monolith_message(
        &self,
        monolith_id: MonolithId,
        message: SocketMessage,
    ) -> anyhow::Result<()> {
        self.monolith_msg_tx
            .send(Context::new(monolith_id, message))
            .await?;
        Ok(())
    }
}

#[derive(Debug, Default)]
pub struct BalancerContext {
    pub clients: HashMap<ClientId, BalancerClient>,
    pub monoliths: HashMap<MonolithId, BalancerMonolith>,
    pub rooms_to_monoliths: HashMap<RoomName, RoomLocator>,
    pub monoliths_by_region: HashMap<String, Vec<MonolithId>>,
    pub monolith_selection: MonolithSelectionStrategy,
}
impl BalancerContext {
    pub fn new() -> Self {
        Default::default()
    }

    #[instrument(skip(self, client), err, fields(client_id = %client.id, room = %client.room))]
    pub async fn add_client(
        &mut self,
        client: BalancerClient,
        monolith_id: MonolithId,
    ) -> anyhow::Result<()> {
        info!("adding client to monolith");
        let Some(monolith) = self.monoliths.get(&monolith_id) else {
            anyhow::bail!("monolith not found");
        };
        let send_handle = monolith.send_handle();
        match send_handle
            .send(B2MJoin {
                room: client.room.clone(),
                client: client.id,
                token: client.token.clone(),
            })
            .await
        {
            Ok(_) => {}
            Err(MonolithSendError::SendTimeoutError(err)) => {
                // should only be a rare edge case
                error!(
                    "failed to send join message to monolith, due to channel issue: {:?}, ",
                    err
                );
                warn!("removing bad monolith");
                self.remove_monolith(monolith_id)?;
                return Err(anyhow::anyhow!("failed to send join message to monolith"));
            }
            Err(err) => {
                warn!("failed to send join message to monolith: {:?}", err);
                return Err(anyhow::anyhow!("failed to send join message to monolith"));
            }
        };
        let monolith = self
            .monoliths
            .get_mut(&monolith_id)
            .ok_or_else(|| anyhow::anyhow!("monolith not found"))?;
        monolith.add_client(&client.room, client.id);
        self.clients.insert(client.id, client);

        Ok(())
    }

    #[instrument(skip(self), err)]
    pub async fn remove_client(&mut self, client_id: ClientId) -> anyhow::Result<()> {
        let Some(removed) = self.clients.remove(&client_id) else {
            anyhow::bail!("client not found in context");
        };
        let Some(locator) = self.rooms_to_monoliths.get(&removed.room) else {
            // If we can't find the room that they are supposedly in, the client shouldn't be here anyway
            warn!("room not found in rooms_to_monoliths");
            return Ok(());
        };
        let monolith_id = locator.monolith_id();
        let send_handle = if let Some(monolith) = self.monoliths.get_mut(&monolith_id) {
            monolith.remove_client(client_id);
            Some(monolith.send_handle())
        } else {
            // Similarly, if we can't find the monolith that the room is supposedly on, the client shouldn't be here anyway
            warn!(
                monolith_id = %monolith_id,
                room = %&removed.room,
                "monolith not found"
            );
            None
        };

        if let Some(send_handle) = send_handle {
            send_handle.send(B2MLeave { client: client_id }).await?;
        }

        Ok(())
    }

    pub fn add_monolith(&mut self, monolith: BalancerMonolith) {
        let id = monolith.id();
        let region = monolith.region().to_string();
        self.monoliths.insert(id, monolith);
        self.monoliths_by_region.entry(region).or_default().push(id);
    }

    pub fn remove_monolith(&mut self, monolith_id: MonolithId) -> anyhow::Result<()> {
        let m = self.monoliths.remove(&monolith_id);
        if let Some(m) = m {
            let region = m.region().to_string();
            self.monoliths_by_region.entry(region).and_modify(|v| {
                v.retain(|x| *x != monolith_id);
            });
        }

        self.rooms_to_monoliths
            .retain(|_, v| v.monolith_id() != monolith_id);

        self.clients.retain(|_, v| v.monolith_id != monolith_id);

        set_connected_monolith_metrics(self.monoliths.len());

        Ok(())
    }

    #[instrument(skip(self, room_name), fields(room = %room_name, load_epoch = %locator.load_epoch()))]
    pub fn add_room(&mut self, room_name: RoomName, locator: RoomLocator) -> anyhow::Result<&Room> {
        debug!("add_room");
        let monolith = self
            .monoliths
            .get_mut(&locator.monolith_id())
            .ok_or(anyhow::anyhow!("monolith not found"))?;
        self.rooms_to_monoliths.insert(room_name.clone(), locator);
        let room = monolith.add_room(&room_name)?;
        Ok(room)
    }

    pub fn remove_room(&mut self, room: &RoomName, monolith_id: MonolithId) -> anyhow::Result<()> {
        debug!(func = "remove_room", %room, %monolith_id);
        let monolith = self
            .monoliths
            .get_mut(&monolith_id)
            .ok_or(anyhow::anyhow!("monolith not found"))?;
        if let Some(locator) = self.rooms_to_monoliths.get(room) {
            if locator.monolith_id() == monolith_id {
                // we have to check if the room is actually loaded on this monolith
                // otherwise we risk unmapping the room from the monolith it's supposed to be on
                self.rooms_to_monoliths.remove(room);
            }
        }
        monolith.remove_room(room);
        Ok(())
    }

    #[instrument(skip(self, metadata), err, fields(room = %metadata.name))]
    pub async fn add_or_sync_room(
        &mut self,
        metadata: RoomMetadata,
        monolith_id: MonolithId,
        load_epoch: u32,
    ) -> anyhow::Result<()> {
        debug!(func = "add_or_sync_room");
        if let Some(locator) = self.rooms_to_monoliths.get(&metadata.name) {
            if locator.monolith_id() != monolith_id {
                warn!(
                    monolith_id = %locator.monolith_id(),
                    monolith_id_new = %monolith_id,
                    room = %metadata.name,
                    load_epoch = %locator.load_epoch(),
                    load_epoch_new = %load_epoch,
                    "room already loaded on a different monolith"
                );
                // this room is loaded on a different monolith than we were expecting
                match locator.load_epoch().cmp(&load_epoch) {
                    std::cmp::Ordering::Less => {
                        // we already have an older version of this room
                        warn!(room = %metadata.name, "unloading room on new monolith because an older version is already loaded");
                        let send_handle = self
                            .monoliths
                            .get(&monolith_id)
                            .ok_or_else(|| anyhow::anyhow!("monolith not found"))?
                            .send_handle();
                        send_handle
                            .send(B2MUnload {
                                room: metadata.name.clone(),
                            })
                            .await?;
                        return Err(anyhow::anyhow!("room already loaded"));
                    }
                    std::cmp::Ordering::Greater => {
                        // we have an newer version of this room, remove it
                        warn!(room = %metadata.name, "unloading room on old monolith because it's the newer version");
                        let old_monolith_id = locator.monolith_id();
                        let send_handle = self
                            .monoliths
                            .get(&old_monolith_id)
                            .ok_or_else(|| anyhow::anyhow!("monolith not found"))?
                            .send_handle();
                        if let Err(err) = send_handle
                            .send(B2MUnload {
                                room: metadata.name.clone(),
                            })
                            .await
                        {
                            warn!(room = %metadata.name, "failed to unload room on old monolith: {:?}", err);
                        }
                        self.remove_room(&metadata.name, old_monolith_id)?;
                    }
                    std::cmp::Ordering::Equal => {
                        // this is really bad, and should never happen
                        error!(room = %metadata.name, "room already loaded on the same version, but different monolith");
                        return Err(anyhow::anyhow!("room already loaded"));
                    }
                }
            }
        }
        let Some(monolith) = self.monoliths.get_mut(&monolith_id) else {
            anyhow::bail!("monolith not found");
        };

        self.rooms_to_monoliths.insert(
            metadata.name.clone(),
            RoomLocator::new(monolith_id, load_epoch),
        );
        monolith.add_or_sync_room(metadata)?;

        Ok(())
    }

    pub fn find_monolith_id(&self, client: ClientId) -> anyhow::Result<MonolithId> {
        let client = self
            .clients
            .get(&client)
            .ok_or(anyhow::anyhow!("client not found"))?;
        let locator = self
            .rooms_to_monoliths
            .get(&client.room)
            .ok_or(anyhow::anyhow!("room not found in rooms_to_monoliths"))?;
        Ok(locator.monolith_id())
    }

    pub fn find_monolith_mut(&mut self, client: ClientId) -> anyhow::Result<&mut BalancerMonolith> {
        let monolith_id = self.find_monolith_id(client)?;
        let monolith = self
            .monoliths
            .get_mut(&monolith_id)
            .ok_or(anyhow::anyhow!("monolith not found"))?;
        Ok(monolith)
    }

    /// Prioritizes monoliths in the same region
    pub fn filter_monoliths(&self) -> Vec<&BalancerMonolith> {
        let in_region = self
            .monoliths_by_region
            .get(BalancerConfig::get().region.as_str());
        if let Some(in_region) = in_region {
            return in_region
                .iter()
                .flat_map(|id| self.monoliths.get(id))
                .collect();
        }

        self.monoliths.values().collect()
    }

    pub fn select_monolith(&self, room: &RoomName) -> anyhow::Result<&BalancerMonolith> {
        let filtered = self.filter_monoliths();
        self.monolith_selection.select_monolith(room, filtered)
    }

    pub fn random_monolith(&self) -> anyhow::Result<&BalancerMonolith> {
        let filtered = self.filter_monoliths();
        self.monolith_selection.random_monolith(filtered)
    }

    #[instrument(skip(self, monolith), err, fields(monolith_id = %monolith))]
    pub async fn unload_room(&self, monolith: MonolithId, room: RoomName) -> anyhow::Result<()> {
        debug!(func = "unload_room", %room, monolith_id = %monolith);
        let monolith = self
            .monoliths
            .get(&monolith)
            .ok_or_else(|| anyhow::anyhow!("monolith not found"))?;
        monolith.send_handle().send(B2MUnload { room }).await?;
        Ok(())
    }

    pub fn current_state(&self) -> BalancerState {
        let monoliths = self
            .monoliths
            .values()
            .map(|m| MonolithState {
                id: m.id(),
                region: m.region().clone(),
                rooms: m
                    .rooms()
                    .iter()
                    .map(|(name, room)| RoomState {
                        name: name.clone(),
                        clients: room
                            .clients()
                            .iter()
                            .map(|c| ClientState {
                                id: *c,
                                // TODO: perhaps refactor to avoid this map lookup?
                                edge_region: self
                                    .clients
                                    .get(c)
                                    .map(|c| c.edge_region.clone())
                                    .unwrap_or_default(),
                            })
                            .collect(),
                    })
                    .collect(),
            })
            .collect();

        BalancerState {
            id: *BALANCER_ID,
            region: BalancerConfig::get().region.clone(),
            monoliths,
        }
    }
}

#[instrument(skip_all, err, fields(client_id = %new_client.id, room = %new_client.room))]
pub async fn join_client(
    ctx: &Arc<RwLock<BalancerContext>>,
    new_client: NewClient,
    client_link_tx: tokio::sync::oneshot::Sender<ClientLink>,
) -> anyhow::Result<()> {
    info!("new client");

    let (monolith_id, should_create_room, room_broadcast_rx, client_inbound_tx, send_handle) = {
        let mut ctx_write = ctx.write().await;

        let (monolith_id, should_create_room) =
            match ctx_write.rooms_to_monoliths.get(&new_client.room) {
                Some(locator) => {
                    debug!("room already loaded on {}", locator.monolith_id());
                    (locator.monolith_id(), false)
                }
                None => {
                    let selected = ctx_write.select_monolith(&new_client.room)?;
                    debug!(
                        "room is not loaded, selected monolith: {:?} (region: {:?})",
                        selected.id(),
                        selected.region()
                    );
                    (selected.id(), true)
                }
            };

        let room_broadcast_rx = if should_create_room {
            ctx_write.add_room(
                new_client.room.clone(),
                RoomLocator::new(monolith_id, u32::MAX),
            )?
        } else {
            let monolith = ctx_write.monoliths.get(&monolith_id).unwrap();
            let room = monolith.rooms().get(&new_client.room).unwrap();
            room
        }
        .new_broadcast_rx();

        let monolith = ctx_write.monoliths.get(&monolith_id).unwrap();
        (
            monolith_id,
            should_create_room,
            room_broadcast_rx,
            monolith.new_inbound_tx(),
            monolith.send_handle(),
        )
    };

    let (client_outbound_unicast_tx, client_outbound_unicast_rx) = tokio::sync::mpsc::channel(100);

    let link = ClientLink::new(
        new_client.id,
        client_inbound_tx,
        room_broadcast_rx,
        client_outbound_unicast_rx,
    );
    let client = BalancerClient::new(new_client, monolith_id, client_outbound_unicast_tx);
    match send_handle
        .send(B2MJoin {
            room: client.room.clone(),
            client: client.id,
            token: client.token.clone(),
        })
        .await
    {
        Ok(_) => {
            let mut ctx_write = ctx.write().await;
            let monolith = ctx_write
                .monoliths
                .get_mut(&monolith_id)
                .ok_or_else(|| anyhow::anyhow!("monolith not found"))?;
            monolith.add_client(&client.room, client.id);
            ctx_write.clients.insert(client.id, client);
        }
        Err(MonolithSendError::SendTimeoutError(err)) => {
            error!(
                "failed to send join message to monolith, due to channel issue: {:?}, ",
                err
            );
            let mut ctx_write = ctx.write().await;
            if should_create_room {
                let _ = ctx_write.remove_room(&client.room, monolith_id);
            }
            warn!("removing bad monolith");
            ctx_write.remove_monolith(monolith_id)?;
            return Err(anyhow::anyhow!("failed to send join message to monolith"));
        }
        Err(err) => {
            warn!("failed to send join message to monolith: {:?}", err);
            if should_create_room {
                let mut ctx_write = ctx.write().await;
                let _ = ctx_write.remove_room(&client.room, monolith_id);
            }
            return Err(anyhow::anyhow!("failed to send join message to monolith"));
        }
    }
    client_link_tx
        .send(link)
        .map_err(|_| anyhow::anyhow!("receiver closed"))?;
    info!("client added");
    Ok(())
}

#[instrument(skip_all, err, fields(client_id = %id))]
pub async fn leave_client(ctx: Arc<RwLock<BalancerContext>>, id: ClientId) -> anyhow::Result<()> {
    info!("client left");

    let (room_name, monolith_id, send_handle) = {
        let mut ctx_write = ctx.write().await;
        let Some(removed) = ctx_write.clients.remove(&id) else {
            anyhow::bail!("client not found in context");
        };
        let room_name = removed.room.clone();
        // Tell the monolith the client joined through, not whichever one the room is mapped to now.
        // The room can be unmapped or reassigned while the client is still connected.
        let monolith_id = removed.monolith_id;
        let send_handle = if let Some(monolith) = ctx_write.monoliths.get_mut(&monolith_id) {
            monolith.remove_client(id);
            Some(monolith.send_handle())
        } else {
            warn!(monolith_id = %monolith_id, room = %removed.room, "monolith not found");
            None
        };
        (room_name, monolith_id, send_handle)
    };

    if let Some(send_handle) = send_handle {
        match send_handle.send(B2MLeave { client: id }).await {
            Ok(_) => {}
            Err(MonolithSendError::SendTimeoutError(err)) => {
                error!(
                    "failed to send leave message to monolith, due to channel issue: {:?}, ",
                    err
                );
                warn!("removing bad monolith");
                ctx.write().await.remove_monolith(monolith_id)?;
                return Err(anyhow::anyhow!("failed to send leave message to monolith"));
            }
            Err(err) => {
                warn!(room = %room_name, client_id = %id, "failed to send leave message to monolith: {:?}", err);
                return Err(anyhow::anyhow!("failed to send leave message to monolith"));
            }
        }
    }

    Ok(())
}

#[instrument(skip_all, err, fields(monolith_id = %monolith.id))]
pub async fn join_monolith(
    ctx: &Arc<RwLock<BalancerContext>>,
    monolith: NewMonolith,
    receiver_tx: tokio::sync::oneshot::Sender<tokio::sync::mpsc::Receiver<SocketMessage>>,
) -> anyhow::Result<JoinHandle<()>> {
    info!("new monolith");
    let mut b = ctx.write().await;
    let (client_inbound_tx, mut client_inbound_rx) = tokio::sync::mpsc::channel(100);
    let (monolith_outbound_tx, monolith_outbound_rx) = tokio::sync::mpsc::channel(100);
    let monolith_outbound_tx = Arc::new(monolith_outbound_tx);
    let monolith = BalancerMonolith::new(monolith, monolith_outbound_tx.clone(), client_inbound_tx);
    receiver_tx
        .send(monolith_outbound_rx)
        .map_err(|_| anyhow::anyhow!("receiver closed"))?;
    let monolith_id = monolith.id();
    b.add_monolith(monolith);
    drop(b);

    let ctx = ctx.clone();
    let monolith_outbound_tx = monolith_outbound_tx.clone();
    let handle = tokio::task::Builder::new()
        .name(format!("monolith {}", monolith_id).as_ref())
        .spawn(async move {
            loop {
                let Some(msg) = (tokio::select! {
                    biased;
                    _ = monolith_outbound_tx.closed() => {
                        None
                    }
                    msg = client_inbound_rx.recv() => {
                        msg
                    }
                }) else {
                    info!("monolith disconnected, stopping client inbound handler");
                    break;
                };

                if let Err(e) =
                    handle_client_inbound(ctx.clone(), msg, monolith_outbound_tx.clone()).await
                {
                    error!("failed to handle client inbound: {:?}", e);
                    if monolith_outbound_tx.is_closed() {
                        info!("monolith disconnected, stopping client inbound handler");
                        break;
                    }
                }
            }
            client_inbound_rx.close();
        })?;
    Ok(handle)
}

async fn handle_client_inbound(
    ctx: Arc<RwLock<BalancerContext>>,
    msg: Context<ClientId, SocketMessage>,
    monolith_outbound_tx: Arc<tokio::sync::mpsc::Sender<SocketMessage>>,
) -> anyhow::Result<()> {
    match msg.message() {
        SocketMessage::Message(Message::Text(_) | Message::Binary(_)) => {
            let raw_value: Box<RawValue> = msg.message().deserialize()?;

            let built_msg: MsgB2M = B2MClientMsg {
                client_id: *msg.id(),
                payload: raw_value,
            }
            .into();
            let text = serde_json::to_string(&built_msg).expect("failed to serialize message");
            let socket_msg = Message::Text(text).into();
            monolith_outbound_tx.send(socket_msg).await?;
        }
        #[allow(deprecated)]
        SocketMessage::Message(Message::Close(_)) | SocketMessage::End => {
            leave_client(ctx, *msg.id()).await?;
        }
        SocketMessage::Message(Message::Frame(_)) => unreachable!(),
        _ => {}
    }
    Ok(())
}

#[instrument(skip_all, err, fields(monolith_id = %id))]
pub async fn leave_monolith(
    ctx: Arc<RwLock<BalancerContext>>,
    id: MonolithId,
) -> anyhow::Result<()> {
    info!("monolith left");
    let mut ctx_write = ctx.write().await;
    ctx_write.remove_monolith(id)?;
    Ok(())
}

async fn add_or_sync_room_ctx(
    ctx: &Arc<RwLock<BalancerContext>>,
    metadata: RoomMetadata,
    monolith_id: MonolithId,
    load_epoch: u32,
) -> anyhow::Result<()> {
    let room_name = metadata.name.clone();

    enum ConflictAction {
        Reject(crate::monolith::MonolithSendHandle),
        Replace(crate::monolith::MonolithSendHandle, MonolithId),
    }

    let conflict = {
        let mut ctx_write = ctx.write().await;
        let locator = ctx_write.rooms_to_monoliths.get(&room_name).copied();

        match locator {
            Some(locator) if locator.monolith_id() != monolith_id => {
                warn!(
                    monolith_id = %locator.monolith_id(),
                    monolith_id_new = %monolith_id,
                    room = %room_name,
                    load_epoch = %locator.load_epoch(),
                    load_epoch_new = %load_epoch,
                    "room already loaded on a different monolith"
                );

                match locator.load_epoch().cmp(&load_epoch) {
                    std::cmp::Ordering::Less => {
                        warn!(room = %room_name, "unloading room on new monolith because an older version is already loaded");
                        let handle = ctx_write
                            .monoliths
                            .get(&monolith_id)
                            .ok_or_else(|| anyhow::anyhow!("monolith not found"))?
                            .send_handle();
                        Some(ConflictAction::Reject(handle))
                    }
                    std::cmp::Ordering::Greater => {
                        warn!(room = %room_name, "unloading room on old monolith because it's the newer version");
                        let old_monolith_id = locator.monolith_id();
                        let handle = ctx_write
                            .monoliths
                            .get(&old_monolith_id)
                            .ok_or_else(|| anyhow::anyhow!("monolith not found"))?
                            .send_handle();
                        ctx_write.remove_room(&room_name, old_monolith_id)?;
                        ctx_write.rooms_to_monoliths.insert(
                            metadata.name.clone(),
                            RoomLocator::new(monolith_id, load_epoch),
                        );
                        let Some(monolith) = ctx_write.monoliths.get_mut(&monolith_id) else {
                            anyhow::bail!("monolith not found");
                        };
                        monolith.add_or_sync_room(metadata.clone())?;
                        Some(ConflictAction::Replace(handle, old_monolith_id))
                    }
                    std::cmp::Ordering::Equal => {
                        error!(room = %room_name, "room already loaded on the same version, but different monolith");
                        return Err(anyhow::anyhow!("room already loaded"));
                    }
                }
            }
            _ => {
                ctx_write.rooms_to_monoliths.insert(
                    metadata.name.clone(),
                    RoomLocator::new(monolith_id, load_epoch),
                );
                let Some(monolith) = ctx_write.monoliths.get_mut(&monolith_id) else {
                    anyhow::bail!("monolith not found");
                };
                monolith.add_or_sync_room(metadata.clone())?;
                None
            }
        }
    };

    match conflict {
        Some(ConflictAction::Reject(handle)) => {
            handle.send(B2MUnload { room: room_name }).await?;
            return Err(anyhow::anyhow!("room already loaded"));
        }
        Some(ConflictAction::Replace(handle, _old_monolith_id)) => {
            if let Err(err) = handle
                .send(B2MUnload {
                    room: room_name.clone(),
                })
                .await
            {
                warn!(room = %room_name, "failed to unload room on old monolith: {:?}", err);
            }
        }
        None => {}
    }

    Ok(())
}

pub async fn dispatch_monolith_message(
    ctx: Arc<RwLock<BalancerContext>>,
    msg: Context<MonolithId, SocketMessage>,
) -> anyhow::Result<()> {
    trace!("monolith message: {:?}", msg);

    let monolith_id = msg.id();

    match msg.message() {
        SocketMessage::Message(Message::Text(_) | Message::Binary(_)) => {
            let msg: MsgM2B = msg.message().deserialize()?;

            debug!("got message from monolith: {:?}", msg);

            match msg {
                MsgM2B::Init(_) => {
                    warn!(
                        "monolith {:?} sent init when it wasn't expected, ignoring",
                        monolith_id
                    );
                }
                MsgM2B::Loaded(msg) => {
                    info!(monolith_id = %monolith_id, room = %msg.room.name, load_epoch = %msg.load_epoch, "room loaded");
                    add_or_sync_room_ctx(&ctx, msg.room, *monolith_id, msg.load_epoch).await?;
                }
                MsgM2B::Unloaded(msg) => {
                    let mut ctx_write = ctx.write().await;
                    let balancer_room_users = ctx_write
                        .clients
                        .values()
                        .filter(|client| client.room == msg.name)
                        .count();
                    let balancer_room_locator = ctx_write.rooms_to_monoliths.get(&msg.name);
                    info!(
                        monolith_id = %monolith_id,
                        room = %msg.name,
                        balancer_room_users,
                        balancer_room_locator = ?balancer_room_locator,
                        "room unloaded"
                    );
                    ctx_write.remove_room(&msg.name, *monolith_id)?;
                }
                MsgM2B::Gossip(msg) => {
                    let to_remove = {
                        let ctx_read = ctx.read().await;
                        ctx_read
                            .monoliths
                            .get(monolith_id)
                            .unwrap()
                            .rooms()
                            .keys()
                            .filter(|room| !msg.rooms.iter().any(|r| r.room.name == **room))
                            .cloned()
                            .collect::<Vec<_>>()
                    };
                    debug!("to_remove: {:?}", to_remove);
                    for gossip_room in msg.rooms {
                        let room_name = gossip_room.room.name.clone();
                        match add_or_sync_room_ctx(
                            &ctx,
                            gossip_room.room,
                            *monolith_id,
                            gossip_room.load_epoch,
                        )
                        .await
                        {
                            Ok(_) => {}
                            Err(err) => {
                                warn!("failed to add room: {:?}", err);
                                let _ = ctx.write().await.remove_room(&room_name, *monolith_id);
                            }
                        }
                    }

                    for room in to_remove {
                        info!(room_name = ?room, "removing room from gossip");
                        let _ = ctx.write().await.remove_room(&room, *monolith_id);
                    }
                }
                MsgM2B::RoomMsg(msg) => {
                    let built_msg = Message::text(msg.payload.to_string());

                    match msg.client_id {
                        Some(client_id) => {
                            let client = {
                                let ctx_read = ctx.read().await;
                                ctx_read
                                    .clients
                                    .get(&client_id)
                                    .map(|client| client.send_handle())
                            };
                            let Some(client) = client else {
                                anyhow::bail!("client not found");
                            };
                            client.send(built_msg).await?;
                        }
                        None => {
                            let ctx_read = ctx.read().await;
                            let Some(room) = ctx_read
                                .monoliths
                                .get(monolith_id)
                                .unwrap()
                                .rooms()
                                .get(&msg.room)
                            else {
                                anyhow::bail!("room not found on monolith");
                            };
                            // broadcast to all clients
                            debug!("broadcasting to clients in room: {:?}", room.name());
                            room.broadcast(built_msg)?;
                        }
                    }
                }
                MsgM2B::Kick(msg) => {
                    let client = {
                        let ctx_read = ctx.read().await;
                        ctx_read
                            .clients
                            .get(&msg.client_id)
                            .map(|client| client.send_handle())
                    };
                    let Some(client) = client else {
                        anyhow::bail!("client not found");
                    };
                    client
                        .send(Message::Close(Some(CloseFrame {
                            code: CloseCode::Library(msg.reason),
                            reason: "".into(),
                        })))
                        .await?;
                }
            }
        }
        #[allow(deprecated)]
        SocketMessage::Message(Message::Close(_)) | SocketMessage::End => {
            leave_monolith(ctx, *monolith_id).await?;
        }
        SocketMessage::Message(Message::Frame(_)) => unreachable!(),
        _ => {}
    }

    Ok(())
}

#[cfg(test)]
mod test {
    use std::time::Duration;

    use ott_balancer_protocol::monolith::M2BRoomMsg;
    use ott_common::discovery::{ConnectionConfig, HostOrIp};
    use serde_json::value::RawValue;
    use std::net::Ipv4Addr;
    use tokio::sync::mpsc::error::TryRecvError;

    use crate::selection::HashRingSelector;

    use super::*;

    #[tokio::test]
    async fn test_clients_add_remove() {
        // a bunch of setup
        BalancerConfig::init_default();
        let room_name = RoomName::from("test");
        let mut ctx = BalancerContext::new();
        let (monolith_outbound_tx, _monolith_outbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx = Arc::new(monolith_outbound_tx);
        let (client_inbound_tx, _client_inbound_rx) = tokio::sync::mpsc::channel(100);
        let (client_unicast_tx, _client_unicast_rx) = tokio::sync::mpsc::channel(100);
        let monolith_id = uuid::Uuid::new_v4().into();
        let monolith = BalancerMonolith::new(
            NewMonolith {
                id: monolith_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx,
            client_inbound_tx,
        );
        let client_id = uuid::Uuid::new_v4().into();
        let client = BalancerClient::new(
            NewClient {
                id: client_id,
                room: room_name.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            monolith_id,
            client_unicast_tx,
        );
        ctx.add_monolith(monolith);
        ctx.add_room(room_name.clone(), RoomLocator::new(monolith_id, 0))
            .expect("failed to add room");

        // add a client
        ctx.add_client(client, monolith_id)
            .await
            .expect("failed to add client");

        // make sure the client is in the context
        assert!(ctx.clients.contains_key(&client_id));

        // make sure the client is in the monolith
        assert!(ctx
            .monoliths
            .get(&monolith_id)
            .unwrap()
            .rooms()
            .get(&room_name)
            .unwrap()
            .clients()
            .contains(&client_id));

        // remove the client
        ctx.remove_client(client_id)
            .await
            .expect("failed to remove client");

        // make sure the client is not in the context
        assert!(!ctx.clients.contains_key(&client_id));

        // make sure the client is not in the monolith
        assert!(!ctx
            .monoliths
            .get(&monolith_id)
            .unwrap()
            .rooms()
            .get(&room_name)
            .unwrap()
            .clients()
            .contains(&client_id));
    }

    #[tokio::test]
    async fn test_client_join_case_insensitive() {
        // a bunch of setup
        BalancerConfig::init_default();
        let room_name = RoomName::from("Foo");
        let join_room_name = RoomName::from("foo");
        let mut ctx = BalancerContext::new();
        let (monolith_outbound_tx, _monolith_outbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx = Arc::new(monolith_outbound_tx);
        let (client_inbound_tx, _client_inbound_rx) = tokio::sync::mpsc::channel(100);
        let (client_unicast_tx, _client_unicast_rx) = tokio::sync::mpsc::channel(100);
        let monolith_id = uuid::Uuid::new_v4().into();
        let monolith = BalancerMonolith::new(
            NewMonolith {
                id: monolith_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx,
            client_inbound_tx,
        );
        let client_id = uuid::Uuid::new_v4().into();
        let client = BalancerClient::new(
            NewClient {
                id: client_id,
                room: join_room_name.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            monolith_id,
            client_unicast_tx,
        );
        ctx.add_monolith(monolith);
        ctx.add_room(room_name.clone(), RoomLocator::new(monolith_id, 0))
            .expect("failed to add room");

        // add a client
        ctx.add_client(client, monolith_id)
            .await
            .expect("failed to add client");

        // make sure the client is in the context
        assert!(ctx.clients.contains_key(&client_id));

        // make sure there is only one room in the monolith, with the client in it
        assert!(ctx
            .monoliths
            .get(&monolith_id)
            .unwrap()
            .rooms()
            .get(&room_name)
            .unwrap()
            .clients()
            .contains(&client_id));
        assert_eq!(ctx.monoliths.get(&monolith_id).unwrap().rooms().len(), 1);
    }

    #[tokio::test]
    async fn should_unload_duplicate_rooms_where_second_load_invalid() {
        // a bunch of setup
        BalancerConfig::init_default();
        let mut ctx = BalancerContext::new();
        let (monolith_outbound_tx_1, _monolith_outbound_rx_1) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_1 = Arc::new(monolith_outbound_tx_1);
        let (client_inbound_tx_1, _client_inbound_rx_1) = tokio::sync::mpsc::channel(100);
        let m1_id = uuid::Uuid::new_v4().into();
        let m1 = BalancerMonolith::new(
            NewMonolith {
                id: m1_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_1,
            client_inbound_tx_1,
        );
        let (monolith_outbound_tx_2, mut monolith_outbound_rx_2) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_2 = Arc::new(monolith_outbound_tx_2);
        let (client_inbound_tx_2, _client_inbound_rx_2) = tokio::sync::mpsc::channel(100);
        let m2_id = uuid::Uuid::new_v4().into();
        let m2 = BalancerMonolith::new(
            NewMonolith {
                id: m2_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3004,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_2,
            client_inbound_tx_2,
        );
        ctx.add_monolith(m1);
        ctx.add_monolith(m2);

        let room_name = RoomName::from("foo");
        ctx.add_or_sync_room(RoomMetadata::default_with_name(room_name.clone()), m1_id, 8)
            .await
            .expect("failed to add room to m1");

        // drain the channel
        while match monolith_outbound_rx_2.try_recv() {
            Ok(_) => true,
            Err(TryRecvError::Empty) => false,
            Err(TryRecvError::Disconnected) => false,
        } {}

        ctx.add_or_sync_room(
            RoomMetadata::default_with_name(room_name.clone()),
            m2_id,
            10,
        )
        .await
        .expect_err("should not be able to add room to m2 because it's already loaded on m1");

        assert_eq!(
            ctx.rooms_to_monoliths.get(&room_name),
            Some(&RoomLocator::new(m1_id, 8))
        );
        let m1 = ctx.monoliths.get(&m1_id).unwrap();
        assert!(m1.has_room(&room_name));
        let m2 = ctx.monoliths.get(&m2_id).unwrap();
        assert!(!m2.has_room(&room_name));

        let msg = monolith_outbound_rx_2.try_recv();
        assert!(matches!(msg, Ok(SocketMessage::Message(Message::Text(_)))));
        match msg {
            Ok(SocketMessage::Message(Message::Text(text))) => {
                let msg: MsgB2M =
                    serde_json::from_str(&text).expect("failed to deserialize message");
                assert!(matches!(msg, MsgB2M::Unload(_)));
            }
            _ => unreachable!(),
        }
    }

    #[tokio::test]
    async fn should_unload_duplicate_rooms_where_2and_load_overrides() {
        // a bunch of setup
        BalancerConfig::init_default();
        let mut ctx = BalancerContext::new();
        let (monolith_outbound_tx_1, mut monolith_outbound_rx_1) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_1 = Arc::new(monolith_outbound_tx_1);
        let (client_inbound_tx_1, _client_inbound_rx_1) = tokio::sync::mpsc::channel(100);
        let m1_id = uuid::Uuid::new_v4().into();
        let m1 = BalancerMonolith::new(
            NewMonolith {
                id: m1_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_1,
            client_inbound_tx_1,
        );
        let (monolith_outbound_tx_2, _monolith_outbound_rx_2) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_2 = Arc::new(monolith_outbound_tx_2);
        let (client_inbound_tx_2, _client_inbound_rx_2) = tokio::sync::mpsc::channel(100);
        let m2_id = uuid::Uuid::new_v4().into();
        let m2 = BalancerMonolith::new(
            NewMonolith {
                id: m2_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3004,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_2,
            client_inbound_tx_2,
        );
        ctx.add_monolith(m1);
        ctx.add_monolith(m2);

        let room_name = RoomName::from("foo");
        ctx.add_or_sync_room(RoomMetadata::default_with_name(room_name.clone()), m1_id, 8)
            .await
            .expect("failed to add room to m1");

        // drain the channel
        while match monolith_outbound_rx_1.try_recv() {
            Ok(_) => true,
            Err(TryRecvError::Empty) => false,
            Err(TryRecvError::Disconnected) => false,
        } {}

        ctx.add_or_sync_room(RoomMetadata::default_with_name(room_name.clone()), m2_id, 6)
            .await
            .expect("should be able to add room to m2 because it's an older version");

        assert_eq!(
            ctx.rooms_to_monoliths.get(&room_name),
            Some(&RoomLocator::new(m2_id, 6))
        );
        let m1 = ctx.monoliths.get(&m1_id).unwrap();
        assert!(!m1.has_room(&room_name));
        let m2 = ctx.monoliths.get(&m2_id).unwrap();
        assert!(m2.has_room(&room_name));

        let msg = monolith_outbound_rx_1.try_recv();
        assert!(matches!(msg, Ok(SocketMessage::Message(Message::Text(_)))));
        match msg {
            Ok(SocketMessage::Message(Message::Text(text))) => {
                let msg: MsgB2M =
                    serde_json::from_str(&text).expect("failed to deserialize message");
                assert!(matches!(msg, MsgB2M::Unload(_)));
            }
            _ => unreachable!(),
        }
    }

    #[tokio::test]
    async fn should_unload_duplicate_rooms_where_second_load_overrides_should_disconnect_clients() {
        // a bunch of setup
        BalancerConfig::init_default();
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        let (monolith_outbound_tx_1, _monolith_outbound_rx_1) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_1 = Arc::new(monolith_outbound_tx_1);
        let (client_inbound_tx_1, _client_inbound_rx_1) = tokio::sync::mpsc::channel(100);
        let m1_id = uuid::Uuid::new_v4().into();
        let m1 = BalancerMonolith::new(
            NewMonolith {
                id: m1_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_1,
            client_inbound_tx_1,
        );
        let (monolith_outbound_tx_2, _monolith_outbound_rx_2) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_2 = Arc::new(monolith_outbound_tx_2);
        let (client_inbound_tx_2, _client_inbound_rx_2) = tokio::sync::mpsc::channel(100);
        let m2_id = uuid::Uuid::new_v4().into();
        let m2 = BalancerMonolith::new(
            NewMonolith {
                id: m2_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3004,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_2,
            client_inbound_tx_2,
        );
        ctx.write().await.add_monolith(m1);
        ctx.write().await.add_monolith(m2);

        let room_name = RoomName::from("foo");
        ctx.write()
            .await
            .add_or_sync_room(RoomMetadata::default_with_name(room_name.clone()), m1_id, 8)
            .await
            .expect("failed to add room to m1");

        // add client to room
        let client_id = uuid::Uuid::new_v4().into();
        let (client_link_tx, client_link_rx) = tokio::sync::oneshot::channel();
        join_client(
            &ctx,
            NewClient {
                id: client_id,
                room: room_name.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            client_link_tx,
        )
        .await
        .expect("failed to add client");
        let mut client_link = client_link_rx.await.expect("failed to get client link");
        let _client = ctx
            .read()
            .await
            .clients
            .get(&client_id)
            .expect("client not found");

        ctx.write()
            .await
            .add_or_sync_room(RoomMetadata::default_with_name(room_name.clone()), m2_id, 6)
            .await
            .expect("should be able to add room to m2 because it's an older version");

        while client_link.outbound_try_recv().is_ok() {}
        let msg = client_link
            .outbound_try_recv()
            .expect_err("channel should be closed");
        assert!(matches!(
            msg,
            tokio::sync::broadcast::error::TryRecvError::Closed
        ));

        // make sure new clients get routed to the new room
        let (client_link_tx, client_link_rx) = tokio::sync::oneshot::channel();
        join_client(
            &ctx,
            NewClient {
                id: client_id,
                room: room_name.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            client_link_tx,
        )
        .await
        .expect("failed to add client");
        let _client_link = client_link_rx.await.expect("failed to get client link");
        let ctx_read = ctx.read().await;
        let _client = ctx_read.clients.get(&client_id).expect("client not found");

        let m2 = ctx_read.monoliths.get(&m2_id).expect("monolith not found");
        let room = m2.rooms().get(&room_name).expect("room not found on m2");
        assert!(room.clients().contains(&client_id));
    }

    #[tokio::test]
    async fn should_prioritize_already_loaded() {
        // a bunch of setup
        BalancerConfig::init_default();
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        ctx.write().await.monolith_selection =
            MonolithSelectionStrategy::HashRing(HashRingSelector {
                config: Default::default(),
            });
        let (monolith_outbound_tx_1, _monolith_outbound_rx_1) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_1 = Arc::new(monolith_outbound_tx_1);
        let (client_inbound_tx_1, _client_inbound_rx_1) = tokio::sync::mpsc::channel(100);
        let m1_id = uuid::Uuid::new_v4().into();
        let m1 = BalancerMonolith::new(
            NewMonolith {
                id: m1_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_1,
            client_inbound_tx_1,
        );
        let (monolith_outbound_tx_2, _monolith_outbound_rx_2) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx_2 = Arc::new(monolith_outbound_tx_2);
        let (client_inbound_tx_2, _client_inbound_rx_2) = tokio::sync::mpsc::channel(100);
        let m2_id = uuid::Uuid::new_v4().into();
        let m2 = BalancerMonolith::new(
            NewMonolith {
                id: m2_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3004,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx_2,
            client_inbound_tx_2,
        );
        ctx.write().await.add_monolith(m1);
        ctx.write().await.add_monolith(m2);

        // determine which monolith the room will get loaded on according to the selector
        let room_name = RoomName::from("foo");
        let routed_id = ctx
            .read()
            .await
            .select_monolith(&room_name)
            .expect("failed to select monolith")
            .id();
        let opposite_id = if routed_id == m1_id { m2_id } else { m1_id };

        ctx.write()
            .await
            .add_or_sync_room(
                RoomMetadata::default_with_name(room_name.clone()),
                opposite_id,
                8,
            )
            .await
            .expect("failed to add room to opposite monolith");

        ctx.write()
            .await
            .add_or_sync_room(
                RoomMetadata::default_with_name(room_name.clone()),
                routed_id,
                10,
            )
            .await
            .expect_err("should not be able to add room to routed monolith because it's already loaded on the opposite monolith");

        // add client to room
        let client_id = uuid::Uuid::new_v4().into();
        let (client_link_tx, client_link_rx) = tokio::sync::oneshot::channel();
        join_client(
            &ctx,
            NewClient {
                id: client_id,
                room: room_name.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            client_link_tx,
        )
        .await
        .expect("failed to add client");
        let mut _client_link = client_link_rx.await.expect("failed to get client link");
        let _client = ctx
            .read()
            .await
            .clients
            .get(&client_id)
            .expect("client not found");
    }

    #[tokio::test]
    async fn should_remove_clients_upon_monolith_removed() {
        // a bunch of setup
        BalancerConfig::init_default();
        let room_name = RoomName::from("foo");
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        let (monolith_outbound_tx, _monolith_outbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx = Arc::new(monolith_outbound_tx);
        let (client_inbound_tx, _client_inbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_id = uuid::Uuid::new_v4().into();
        let monolith = BalancerMonolith::new(
            NewMonolith {
                id: monolith_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx,
            client_inbound_tx,
        );
        let client_id = uuid::Uuid::new_v4().into();
        ctx.write().await.add_monolith(monolith);
        ctx.write()
            .await
            .add_room(room_name.clone(), RoomLocator::new(monolith_id, 0))
            .expect("failed to add room");

        // add a client
        let (client_link_tx, client_link_rx) = tokio::sync::oneshot::channel();
        join_client(
            &ctx,
            NewClient {
                id: client_id,
                room: room_name.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            client_link_tx,
        )
        .await
        .expect("failed to add client");
        let _client_link = client_link_rx.await.expect("failed to get client link");

        // make sure the client is in the context
        assert!(ctx.read().await.clients.contains_key(&client_id));

        // make sure the client is in the monolith
        assert!(ctx
            .read()
            .await
            .monoliths
            .get(&monolith_id)
            .unwrap()
            .rooms()
            .get(&room_name)
            .unwrap()
            .clients()
            .contains(&client_id));

        // remove the monolith
        ctx.write()
            .await
            .remove_monolith(monolith_id)
            .expect("failed to remove monolith");

        // make sure the client is not in the context anymore
        assert!(!ctx.read().await.clients.contains_key(&client_id));
    }

    #[tokio::test]
    async fn leave_client_notifies_monolith_when_room_is_unmapped() {
        BalancerConfig::init_default();
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        let room_name = RoomName::from("test");
        let (monolith_outbound_tx, mut monolith_outbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx = Arc::new(monolith_outbound_tx);
        let (client_inbound_tx, _client_inbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_id = uuid::Uuid::new_v4().into();
        let monolith = BalancerMonolith::new(
            NewMonolith {
                id: monolith_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx,
            client_inbound_tx,
        );
        ctx.write().await.add_monolith(monolith);

        let client_id = uuid::Uuid::new_v4().into();
        let (client_link_tx, _client_link_rx) = tokio::sync::oneshot::channel();
        join_client(
            &ctx,
            NewClient {
                id: client_id,
                room: room_name.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            client_link_tx,
        )
        .await
        .expect("failed to join client");
        monolith_outbound_rx.try_recv().expect("expected B2MJoin");

        ctx.write()
            .await
            .remove_room(&room_name, monolith_id)
            .expect("failed to remove room");

        leave_client(ctx.clone(), client_id)
            .await
            .expect("failed to leave client");

        assert!(
            monolith_outbound_rx.try_recv().is_ok(),
            "monolith was not told that the client left"
        );
    }

    async fn add_test_monolith(
        ctx: &Arc<RwLock<BalancerContext>>,
    ) -> (MonolithId, tokio::sync::mpsc::Receiver<SocketMessage>) {
        let (outbound_tx, outbound_rx) = tokio::sync::mpsc::channel(100);
        let (client_inbound_tx, _) = tokio::sync::mpsc::channel(100);
        let id = uuid::Uuid::new_v4().into();
        let monolith = BalancerMonolith::new(
            NewMonolith {
                id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            Arc::new(outbound_tx),
            client_inbound_tx,
        );
        ctx.write().await.add_monolith(monolith);
        (id, outbound_rx)
    }

    async fn join_test_client(ctx: &Arc<RwLock<BalancerContext>>, room: &RoomName) -> ClientId {
        let id = uuid::Uuid::new_v4().into();
        let (client_link_tx, _client_link_rx) = tokio::sync::oneshot::channel();
        join_client(
            ctx,
            NewClient {
                id,
                room: room.clone(),
                edge_region: Default::default(),
                token: "test".into(),
            },
            client_link_tx,
        )
        .await
        .expect("failed to join client");
        id
    }

    #[tokio::test]
    async fn leave_client_notifies_joined_monolith_when_room_is_reassigned() {
        BalancerConfig::init_default();
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        let room_name = RoomName::from("test");
        let (first_id, mut first_rx) = add_test_monolith(&ctx).await;
        let client_id = join_test_client(&ctx, &room_name).await;
        first_rx.try_recv().expect("expected B2MJoin");

        let (second_id, mut second_rx) = add_test_monolith(&ctx).await;
        {
            let mut ctx_write = ctx.write().await;
            ctx_write
                .remove_room(&room_name, first_id)
                .expect("failed to remove room");
            ctx_write
                .add_room(room_name.clone(), RoomLocator::new(second_id, 0))
                .expect("failed to add room");
        }

        leave_client(ctx.clone(), client_id)
            .await
            .expect("failed to leave client");

        assert!(
            first_rx.try_recv().is_ok(),
            "joined monolith was not told that the client left"
        );
        assert!(second_rx.try_recv().is_err(), "wrong monolith was told");
    }

    #[tokio::test]
    async fn remove_monolith_keeps_unmapped_clients_of_other_monoliths() {
        BalancerConfig::init_default();
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        let room_name = RoomName::from("test");
        let (first_id, _first_rx) = add_test_monolith(&ctx).await;
        let client_id = join_test_client(&ctx, &room_name).await;

        let (second_id, _second_rx) = add_test_monolith(&ctx).await;
        let mut ctx_write = ctx.write().await;
        ctx_write
            .remove_room(&room_name, first_id)
            .expect("failed to remove room");
        ctx_write
            .remove_monolith(second_id)
            .expect("failed to remove monolith");

        assert!(ctx_write.clients.contains_key(&client_id));
    }

    #[tokio::test]
    async fn join_client_does_not_hold_context_lock_while_waiting_for_monolith_send() {
        BalancerConfig::init_default();
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        let room_name = RoomName::from("test");
        let (monolith_outbound_tx, mut monolith_outbound_rx) = tokio::sync::mpsc::channel(1);
        let monolith_outbound_tx = Arc::new(monolith_outbound_tx);
        let (client_inbound_tx, _client_inbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_id = uuid::Uuid::new_v4().into();
        let monolith = BalancerMonolith::new(
            NewMonolith {
                id: monolith_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx,
            client_inbound_tx,
        );
        ctx.write().await.add_monolith(monolith);
        ctx.read()
            .await
            .monoliths
            .get(&monolith_id)
            .unwrap()
            .send_handle()
            .send(B2MUnload {
                room: RoomName::from("occupied"),
            })
            .await
            .expect("failed to prefill monolith channel");

        let (client_link_tx, client_link_rx) = tokio::sync::oneshot::channel();
        let join_ctx = ctx.clone();
        let join = tokio::spawn(async move {
            join_client(
                &join_ctx,
                NewClient {
                    id: uuid::Uuid::new_v4().into(),
                    room: room_name.clone(),
                    edge_region: Default::default(),
                    token: "test".into(),
                },
                client_link_tx,
            )
            .await
        });

        tokio::time::sleep(Duration::from_millis(25)).await;
        let guard = tokio::time::timeout(Duration::from_millis(100), ctx.write())
            .await
            .expect("write lock should not be blocked by monolith send");
        drop(guard);

        let _ = monolith_outbound_rx.recv().await;
        join.await
            .expect("join task should complete")
            .expect("join should succeed");
        let _ = client_link_rx
            .await
            .expect("client link should be returned");
    }

    #[tokio::test]
    async fn dispatch_room_message_does_not_hold_context_lock_while_waiting_for_client_send() {
        BalancerConfig::init_default();
        let ctx = Arc::new(RwLock::new(BalancerContext::new()));
        let room_name = RoomName::from("test");
        let (monolith_outbound_tx, _monolith_outbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_outbound_tx = Arc::new(monolith_outbound_tx);
        let (client_inbound_tx, _client_inbound_rx) = tokio::sync::mpsc::channel(100);
        let monolith_id = uuid::Uuid::new_v4().into();
        let monolith = BalancerMonolith::new(
            NewMonolith {
                id: monolith_id,
                region: Default::default(),
                config: ConnectionConfig {
                    host: HostOrIp::Ip(Ipv4Addr::LOCALHOST.into()),
                    port: 3002,
                },
                proxy_port: 3000,
            },
            monolith_outbound_tx,
            client_inbound_tx,
        );
        let client_id = uuid::Uuid::new_v4().into();
        let (client_tx, client_rx) = tokio::sync::mpsc::channel(1);

        {
            let mut ctx_write = ctx.write().await;
            ctx_write.add_monolith(monolith);
            ctx_write
                .add_room(room_name.clone(), RoomLocator::new(monolith_id, 0))
                .expect("failed to add room");
            ctx_write
                .monoliths
                .get_mut(&monolith_id)
                .unwrap()
                .add_client(&room_name, client_id);
            ctx_write.clients.insert(
                client_id,
                BalancerClient::new(
                    NewClient {
                        id: client_id,
                        room: room_name.clone(),
                        edge_region: Default::default(),
                        token: "test".into(),
                    },
                    monolith_id,
                    client_tx.clone(),
                ),
            );
        }

        client_tx
            .send(Message::Text("occupied".into()).into())
            .await
            .expect("failed to fill client channel");

        let payload = RawValue::from_string("{}".to_owned()).expect("payload should be valid");
        let message = MsgM2B::RoomMsg(M2BRoomMsg {
            room: room_name,
            client_id: Some(client_id),
            payload,
        });
        let text = serde_json::to_string(&message).expect("failed to serialize message");

        let task = tokio::spawn(dispatch_monolith_message(
            ctx.clone(),
            Context::new(monolith_id, Message::Text(text).into()),
        ));

        tokio::time::sleep(Duration::from_millis(25)).await;
        let guard = tokio::time::timeout(Duration::from_millis(100), ctx.write())
            .await
            .expect("write lock should not be blocked by client send");
        drop(guard);

        drop(client_rx);
        assert!(task.await.expect("task should complete").is_err());
    }
}
