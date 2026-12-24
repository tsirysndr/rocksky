//! `app.rocksky.theme.settings`
//!
//! Generated from the lexicon by `rocksky-lexicon-codegen`. Do not edit:
//! change `apps/api/pkl/defs/**.pkl`, regenerate the JSON, then rerun
//! `cargo run -p rocksky-lexicon-codegen`.

#![allow(unused_imports)]

use super::super::super::super::Blob;
use serde::{Deserialize, Serialize};

/// The lexicon this module was generated from.
pub const NSID: &str = "app.rocksky.theme.settings";

/// A user's appearance settings: the theme in use and the themes they
/// wrote. One record per user (rkey: self).
///
/// Record key: `literal:self`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// When this settings record was first created. Format: `datetime`.
    pub created_at: String,
    /// Identifier of the theme in use: a built-in preset id or one of `themes`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_theme: Option<String>,
    pub themes: Vec<super::super::super::super::app::rocksky::theme::defs::CustomTheme>,
    /// When this settings record was last updated. Format: `datetime`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}
