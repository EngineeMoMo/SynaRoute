use super::CategoryType;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyState {
    pub category_id: CategoryType,
    pub port: Option<u16>,
    pub status: String,
    #[serde(default)]
    pub restore_pending: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}
