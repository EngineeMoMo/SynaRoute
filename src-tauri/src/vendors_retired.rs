use crate::model::{AppConfig, Protocol, Vendor};

struct Retired {
    id: &'static str,
    name: &'static str,
    url: &'static str,
    model: Option<&'static str>,
}

const PREVIOUS: &[Retired] = &[
    Retired {
        id: "nvidia",
        name: "NVIDIA API Catalog",
        url: "https://integrate.api.nvidia.com/v1",
        model: None,
    },
    Retired {
        id: "modelscope",
        name: "魔搭 ModelScope",
        url: "https://api-inference.modelscope.cn/v1",
        model: None,
    },
    Retired {
        id: "xingchenagi",
        name: "星辰 XingChenAGI",
        url: "https://api-maas.teleai.com.cn/v1",
        model: Some("Xing4.1-Preview"),
    },
    Retired {
        id: "moonshot-global",
        name: "Moonshot Kimi (Global)",
        url: "https://api.moonshot.ai/v1",
        model: None,
    },
    Retired {
        id: "siliconflow-global",
        name: "SiliconFlow (Global)",
        url: "https://api.siliconflow.com/v1",
        model: None,
    },
];

#[cfg(target_os = "linux")]
pub(crate) fn old_endpoint(id: &str) -> Option<(&'static str, Protocol)> {
    PREVIOUS
        .iter()
        .find(|old| old.id == id)
        .map(|old| (old.url, Protocol::OpenaiChat))
}

impl Retired {
    fn unchanged(&self, vendor: &Vendor) -> bool {
        vendor.name == self.name
            && vendor.default_base_url == self.url
            && vendor.default_protocol == Protocol::OpenaiChat
            && vendor.icon.is_none()
            && match (self.model, vendor.preset_models.as_slice()) {
                (None, []) => true,
                (Some(id), [model]) => {
                    model.real_name == id
                        && model.display_name.as_deref() == Some(id)
                        && model.context_window.is_none()
                }
                _ => false,
            }
    }
}

pub(crate) fn migrate(config: &mut AppConfig) -> bool {
    let mut changed = false;
    config.vendors.retain_mut(|vendor| {
        let Some(old) = PREVIOUS
            .iter()
            .find(|old| vendor.builtin && vendor.id == old.id)
        else {
            return true;
        };
        changed = true;
        vendor.builtin = false;
        !old.unchanged(vendor) || config.keys.iter().any(|key| key.vendor == vendor.id)
    });
    changed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_only_unused_untouched_seeds_and_never_changes_keys() {
        let saved = |old: &Retired| Vendor {
            id: old.id.into(),
            name: old.name.into(),
            default_base_url: old.url.into(),
            default_protocol: Protocol::OpenaiChat,
            builtin: true,
            icon: None,
            preset_models: vec![],
        };
        let mut config = AppConfig::default();
        config.vendors.extend([
            saved(&PREVIOUS[0]),
            saved(&PREVIOUS[1]),
            saved(&PREVIOUS[3]),
        ]);
        config.vendors[1].name = "private label".into();
        let mut key = crate::service::tests::key(crate::model::CategoryType::Codex);
        key.vendor = PREVIOUS[3].id.into();
        config.keys.push(key.clone());
        assert!(migrate(&mut config));
        assert_eq!(
            config
                .vendors
                .iter()
                .map(|vendor| vendor.id.as_str())
                .collect::<Vec<_>>(),
            ["modelscope", "moonshot-global"]
        );
        assert!(config.vendors.iter().all(|vendor| !vendor.builtin));
        assert_eq!(config.vendors[0].name, "private label");
        assert_eq!(
            serde_json::to_value(&config.keys[0]).unwrap(),
            serde_json::to_value(key).unwrap()
        );
        assert!(!migrate(&mut config));
        assert!(Vendor::builtin_seed()
            .iter()
            .all(|vendor| !PREVIOUS.iter().any(|old| vendor.id == old.id)));
    }
}
