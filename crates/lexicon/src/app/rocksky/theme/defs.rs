//! `app.rocksky.theme.defs`
//!
//! Generated from the lexicon by `rocksky-lexicon-codegen`. Do not edit:
//! change `apps/api/pkl/defs/**.pkl`, regenerate the JSON, then rerun
//! `cargo run -p rocksky-lexicon-codegen`.

#![allow(unused_imports)]

use super::super::super::super::Blob;
use serde::{Deserialize, Serialize};

/// The lexicon this module was generated from.
pub const NSID: &str = "app.rocksky.theme.defs";

/// A theme the user wrote: a name, whether it is dark or light, and its
/// variables.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomTheme {
    /// Whether the theme is dark or light, derived from its background. Known
    /// values: `dark`, `light`.
    pub base: String,
    /// Stable identifier, unique within the user's themes.
    pub id: String,
    pub name: String,
    pub variables: Vec<Variable>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsView {
    /// When this settings record was first created. Format: `datetime`.
    pub created_at: String,
    /// Identifier of the theme in use: a built-in preset id or one of `themes`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_theme: Option<String>,
    pub themes: Vec<CustomTheme>,
    /// When this settings record was last updated. Format: `datetime`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

/// One CSS custom property of a theme.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Variable {
    /// The custom property, including the leading `--` (e.g.
    /// `--color-background`).
    pub name: String,
    /// Any CSS colour or value accepted by the property.
    pub value: String,
}
