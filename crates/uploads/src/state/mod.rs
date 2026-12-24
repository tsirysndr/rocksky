use crate::catalogue::Catalogue;
use crate::config::Config;
use crate::storage::Objects;
use crate::store::Store;
use crate::tokens::Tokens;
use crate::typesense::Index;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<Config>,
    pub store: Arc<dyn Store>,
    pub objects: Arc<dyn Objects>,
    pub catalogue: Arc<dyn Catalogue>,
    pub tokens: Arc<dyn Tokens>,
    pub index: Arc<dyn Index>,
    pub http: reqwest::Client,
}
