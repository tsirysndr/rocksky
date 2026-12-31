//! WebRTC transport for consoles. The console is always the offerer and
//! opens the data channels (`ctl` reliable, `rt` unreliable); this side
//! answers. Signalling travels either through the Rocksky relay (trickle
//! ICE) or a loopback HTTP endpoint (full answer after gathering).

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use anyhow::{anyhow, Result};
use bytes::Bytes;
use tokio::sync::mpsc;
use webrtc::api::setting_engine::SettingEngine;
use webrtc::api::{APIBuilder, API};
use webrtc::data_channel::data_channel_message::DataChannelMessage;
use webrtc::data_channel::RTCDataChannel;
use webrtc::ice_transport::ice_candidate::{RTCIceCandidate, RTCIceCandidateInit};
use webrtc::ice_transport::ice_server::RTCIceServer;
use webrtc::peer_connection::configuration::RTCConfiguration;
use webrtc::peer_connection::peer_connection_state::RTCPeerConnectionState;
use webrtc::peer_connection::sdp::session_description::RTCSessionDescription;
use webrtc::peer_connection::RTCPeerConnection;

pub const CTL: &str = "ctl";
pub const RT: &str = "rt";
const SEND_TIMEOUT: Duration = Duration::from_secs(2);

pub enum Inbound {
    Opened {
        peer: String,
        label: String,
    },
    Message {
        peer: String,
        label: String,
        data: Bytes,
    },
    Closed {
        peer: String,
    },
}

pub struct Peer {
    pub id: String,
    pc: Arc<RTCPeerConnection>,
    channels: StdMutex<HashMap<String, Arc<RTCDataChannel>>>,
    closed: AtomicBool,
}

impl Peer {
    pub fn has(&self, label: &str) -> bool {
        self.channels.lock().unwrap().contains_key(label)
    }

    pub fn is_closed(&self) -> bool {
        self.closed.load(Ordering::Relaxed)
    }

    /// Sends on `label`; false when the channel is missing or the send failed.
    ///
    /// A send blocks once the SCTP queue to a peer that stopped acknowledging
    /// fills up, and the peer connection can sit in "disconnected" without
    /// ever failing. Bounding the wait keeps one stale console from wedging
    /// the command and telemetry loops for everyone else; a peer that times
    /// out is marked closed so the loops drop it.
    pub async fn send(&self, label: &str, data: Vec<u8>) -> bool {
        if self.is_closed() {
            return false;
        }
        let dc = self.channels.lock().unwrap().get(label).cloned();
        let Some(dc) = dc else { return false };
        match tokio::time::timeout(SEND_TIMEOUT, dc.send(&Bytes::from(data))).await {
            Ok(Ok(_)) => true,
            Ok(Err(_)) => false,
            Err(_) => {
                if !self.closed.swap(true, Ordering::Relaxed) {
                    tracing::warn!(session = %self.id, "dj console stopped reading; dropping it");
                    let pc = self.pc.clone();
                    tokio::spawn(async move {
                        let _ = pc.close().await;
                    });
                }
                false
            }
        }
    }

    /// Telemetry prefers the unreliable channel and falls back to `ctl`.
    pub async fn send_rt(&self, data: Vec<u8>) -> bool {
        if self.has(RT) {
            self.send(RT, data).await
        } else {
            self.send(CTL, data).await
        }
    }

    pub async fn add_ice(&self, candidate: RTCIceCandidateInit) -> Result<()> {
        self.pc.add_ice_candidate(candidate).await?;
        Ok(())
    }

    pub async fn close(&self) {
        self.closed.store(true, Ordering::Relaxed);
        let _ = self.pc.close().await;
    }
}

pub struct Rtc {
    api: API,
    ice_servers: Vec<String>,
}

impl Rtc {
    pub fn new(ice_servers: Vec<String>) -> Result<Self> {
        let mut setting = SettingEngine::default();
        setting.set_ice_timeouts(
            Some(Duration::from_secs(5)),
            Some(Duration::from_secs(25)),
            Some(Duration::from_secs(2)),
        );
        let api = APIBuilder::new().with_setting_engine(setting).build();
        Ok(Rtc { api, ice_servers })
    }

    /// Answers `offer_sdp`. With `trickle`, candidates go out through
    /// `ice_tx` as they appear and the answer returns at once; otherwise the
    /// answer is returned complete once gathering finished.
    pub async fn answer(
        &self,
        id: String,
        offer_sdp: String,
        inbox: mpsc::UnboundedSender<Inbound>,
        ice_tx: Option<mpsc::UnboundedSender<(String, RTCIceCandidateInit)>>,
    ) -> Result<(Arc<Peer>, String)> {
        let config = RTCConfiguration {
            ice_servers: self
                .ice_servers
                .iter()
                .map(|u| RTCIceServer {
                    urls: vec![u.clone()],
                    ..Default::default()
                })
                .collect(),
            ..Default::default()
        };
        let pc = Arc::new(self.api.new_peer_connection(config).await?);
        let peer = Arc::new(Peer {
            id: id.clone(),
            pc: pc.clone(),
            channels: StdMutex::new(HashMap::new()),
            closed: AtomicBool::new(false),
        });

        {
            let peer = peer.clone();
            let inbox = inbox.clone();
            pc.on_data_channel(Box::new(move |dc: Arc<RTCDataChannel>| {
                let label = dc.label().to_string();
                peer.channels
                    .lock()
                    .unwrap()
                    .insert(label.clone(), dc.clone());
                let inbox = inbox.clone();
                let peer_id = peer.id.clone();
                Box::pin(async move {
                    {
                        let inbox = inbox.clone();
                        let peer_id = peer_id.clone();
                        let label = label.clone();
                        dc.on_open(Box::new(move || {
                            let _ = inbox.send(Inbound::Opened {
                                peer: peer_id.clone(),
                                label: label.clone(),
                            });
                            Box::pin(async {})
                        }));
                    }
                    dc.on_message(Box::new(move |msg: DataChannelMessage| {
                        let _ = inbox.send(Inbound::Message {
                            peer: peer_id.clone(),
                            label: label.clone(),
                            data: msg.data,
                        });
                        Box::pin(async {})
                    }));
                })
            }));
        }
        {
            let peer = peer.clone();
            let inbox = inbox.clone();
            pc.on_peer_connection_state_change(Box::new(move |state: RTCPeerConnectionState| {
                // Disconnected is transient and usually heals; the ICE agent
                // reports Failed on its own once it has given up.
                if matches!(
                    state,
                    RTCPeerConnectionState::Failed | RTCPeerConnectionState::Closed
                ) && !peer.closed.swap(true, Ordering::Relaxed)
                {
                    let _ = inbox.send(Inbound::Closed {
                        peer: peer.id.clone(),
                    });
                }
                Box::pin(async {})
            }));
        }
        let trickle = ice_tx.is_some();
        if let Some(ice_tx) = ice_tx {
            let id = id.clone();
            pc.on_ice_candidate(Box::new(move |c: Option<RTCIceCandidate>| {
                if let Some(c) = c {
                    if let Ok(init) = c.to_json() {
                        let _ = ice_tx.send((id.clone(), init));
                    }
                }
                Box::pin(async {})
            }));
        }

        let offer = RTCSessionDescription::offer(offer_sdp)?;
        pc.set_remote_description(offer).await?;
        let answer = pc.create_answer(None).await?;
        let mut gathered = pc.gathering_complete_promise().await;
        pc.set_local_description(answer).await?;
        if !trickle {
            let _ = tokio::time::timeout(Duration::from_secs(3), gathered.recv()).await;
        }
        let local = pc
            .local_description()
            .await
            .ok_or_else(|| anyhow!("no local description"))?;
        Ok((peer, local.sdp))
    }
}
