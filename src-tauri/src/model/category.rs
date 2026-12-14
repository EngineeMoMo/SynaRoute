use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy)]
pub struct CategoryMeta {
    pub id: CategoryType,
    pub wire_id: &'static str,
    pub display_name: &'static str,
    pub default_port: u16,
    pub tier_rewrite: bool,
    pub strict_model_id: bool,
}

macro_rules! clients {
    ($($(#[$attr:meta])* $variant:ident, $id:literal, $name:literal, $port:literal, $tiers:literal, $strict:literal;)+) => {
        #[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
        pub enum CategoryType { $($(#[$attr])* #[serde(rename = $id)] $variant,)+ }

        impl CategoryType {
            pub const ALL: [Self; 11] = [$(Self::$variant,)+];
            pub fn meta(self) -> &'static CategoryMeta {
                match self { $(Self::$variant => &CategoryMeta {
                    id: Self::$variant, wire_id: $id, display_name: $name, default_port: $port,
                    tier_rewrite: $tiers, strict_model_id: $strict,
                },)+ }
            }
        }
    };
}

clients! {
    #[default] ClaudeCli, "claude-cli", "Claude CLI", 47100, true, false;
    ClaudeDesktop, "claude-desktop", "Claude 桌面端", 47102, true, true;
    Codex, "codex", "Codex", 47101, false, false;
    OpenCode, "opencode", "OpenCode", 47103, false, false;
    Grok, "grok", "Grok Build", 47104, false, false;
    Hermes, "hermes", "Hermes Agent", 47105, false, false;
    Pi, "pi", "Pi", 47106, false, false;
    Mcode, "mcode", "MiniMax Code", 47107, false, false;
    OpenClaw, "openclaw", "OpenClaw", 47108, false, false;
    Omp, "omp", "Oh My Pi", 47109, false, false;
    Kimi, "kimi", "Kimi Code", 47110, false, false;
}

impl CategoryType {
    pub const AUTO_CONFIG: [Self; 3] = [Self::ClaudeCli, Self::ClaudeDesktop, Self::Codex];

    pub fn other_ports(self, configured: &std::collections::BTreeMap<Self, u16>) -> Vec<u16> {
        Self::ALL.into_iter().filter(|other| *other != self).filter_map(|other| {
            let default = other.meta().default_port;
            configured.get(&other).copied().or_else(|| (configured.get(&self) != Some(&default)).then_some(default))
        }).filter(|port| *port != 0).collect()
    }

    pub fn explicit_config(self) -> bool { !Self::AUTO_CONFIG.contains(&self) }
    pub fn as_str(&self) -> &'static str { self.meta().wire_id }
    pub fn display_name(&self) -> &'static str { self.meta().display_name }
    pub fn from_str(id: &str) -> Option<Self> { Self::ALL.iter().map(|client| client.meta()).find(|row| row.wire_id == id).map(|row| row.id) }
}
