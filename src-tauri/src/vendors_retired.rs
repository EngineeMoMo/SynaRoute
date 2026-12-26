//! 撤下的内置厂商，以及老用户升级时怎么处理它们。
//!
//! 内置项在界面上改不了也删不掉，所以光从种子里拿掉不够，老用户配置里存着的那一份也要
//! 处理：没被 Key 用到、也没改过的直接删掉；其余转成自定义厂商留下，由用户自己改、自己删。
//! Key 自带地址和协议，这里一律不动它们。
//!
//! [`PREVIOUS`] 必须与当时写进用户配置的内容逐字一致，差一个字符就会把没动过的条目当成
//! 「改过」而留下来。撤下新条目时整条搬过来，不要重新打一遍。

use crate::model::{AppConfig, Protocol, Vendor};

struct Retired {
    id: &'static str,
    name: &'static str,
    url: &'static str,
    /// 预设模型：真实模型名、显示名、上下文窗口。
    models: &'static [(&'static str, &'static str, Option<u32>)],
}

const PREVIOUS: &[Retired] = &[
    // 2026-12-10 加入，次日撤下。
    Retired {
        id: "nvidia",
        name: "NVIDIA API Catalog",
        url: "https://integrate.api.nvidia.com/v1",
        models: &[],
    },
    Retired {
        id: "modelscope",
        name: "魔搭 ModelScope",
        url: "https://api-inference.modelscope.cn/v1",
        models: &[],
    },
    Retired {
        id: "xingchenagi",
        name: "星辰 XingChenAGI",
        url: "https://api-maas.teleai.com.cn/v1",
        models: &[("Xing4.1-Preview", "Xing4.1-Preview", None)],
    },
    Retired {
        id: "moonshot-global",
        name: "Moonshot Kimi (Global)",
        url: "https://api.moonshot.ai/v1",
        models: &[],
    },
    Retired {
        id: "siliconflow-global",
        name: "SiliconFlow (Global)",
        url: "https://api.siliconflow.com/v1",
        models: &[],
    },
    // 2026-12-25 撤下：只留大公司。这 11 条从 0.1.39 到 0.1.133 没有变过。
    Retired {
        id: "lingyiwanwu",
        name: "零一万物 Yi",
        url: "https://api.lingyiwanwu.com/v1",
        models: &[("yi-lightning", "Yi Lightning", None), ("yi-large", "Yi Large", None)],
    },
    Retired {
        id: "baichuan",
        name: "百川智能",
        url: "https://api.baichuan-ai.com/v1",
        models: &[
            ("Baichuan4-Turbo", "Baichuan4 Turbo", None),
            ("Baichuan4-Air", "Baichuan4 Air", None),
        ],
    },
    Retired {
        id: "infini",
        name: "无问芯穹 Infini-AI",
        url: "https://cloud.infini-ai.com/maas/v1",
        models: &[],
    },
    Retired {
        id: "openrouter",
        name: "OpenRouter",
        url: "https://openrouter.ai/api/v1",
        models: &[
            ("anthropic/claude-opus-5", "Claude Opus 5", Some(1_000_000)),
            ("anthropic/claude-sonnet-5", "Claude Sonnet 5", Some(1_000_000)),
            ("moonshotai/kimi-k3", "Kimi K3", Some(1_048_576)),
            ("z-ai/glm-5.3", "GLM-5.3", Some(1_048_576)),
            ("deepseek/deepseek-v4-pro", "DeepSeek V4 Pro", Some(1_048_576)),
        ],
    },
    Retired {
        id: "groq",
        name: "Groq",
        url: "https://api.groq.com/openai/v1",
        models: &[
            ("openai/gpt-oss-120b", "GPT-OSS 120B", Some(131_072)),
            ("openai/gpt-oss-20b", "GPT-OSS 20B", Some(131_072)),
            ("minimaxai/minimax-m2.7", "MiniMax M2.7", Some(196_608)),
        ],
    },
    Retired {
        id: "together",
        name: "Together AI",
        url: "https://api.together.ai/v1",
        models: &[
            ("moonshotai/Kimi-K3", "Kimi K3", Some(1_048_576)),
            ("zai-org/GLM-5.2", "GLM-5.2", Some(1_000_000)),
            ("deepseek-ai/DeepSeek-V4-Pro", "DeepSeek V4 Pro", Some(512_000)),
            ("openai/gpt-oss-120b", "GPT-OSS 120B", Some(128_000)),
        ],
    },
    Retired {
        id: "fireworks",
        name: "Fireworks AI",
        url: "https://api.fireworks.ai/inference/v1",
        models: &[
            ("accounts/fireworks/models/kimi-k3", "Kimi K3", Some(1_048_576)),
            ("accounts/fireworks/models/deepseek-v4-pro", "DeepSeek V4 Pro", Some(1_048_576)),
            ("accounts/fireworks/models/glm-5p2", "GLM-5.2", Some(1_048_576)),
        ],
    },
    Retired {
        id: "deepinfra",
        name: "DeepInfra",
        url: "https://api.deepinfra.com/v1/openai",
        models: &[
            ("moonshotai/Kimi-K3", "Kimi K3", Some(1_048_576)),
            ("deepseek-ai/DeepSeek-V4-Pro-0813", "DeepSeek V4 Pro", Some(1_048_576)),
            ("zai-org/GLM-5.2", "GLM-5.2", Some(1_048_576)),
        ],
    },
    Retired {
        id: "novita",
        name: "Novita AI",
        url: "https://api.novita.ai/openai/v1",
        models: &[
            ("zai-org/glm-5.2", "GLM-5.2", Some(1_000_000)),
            ("deepseek/deepseek-v4-pro", "DeepSeek V4 Pro", Some(1_000_000)),
            ("minimax/minimax-m3", "MiniMax M3", Some(1_000_000)),
        ],
    },
    Retired {
        id: "siliconflow",
        name: "硅基流动 SiliconFlow",
        url: "https://api.siliconflow.cn/v1",
        models: &[
            ("deepseek-ai/DeepSeek-V4-Flash", "DeepSeek V4 Flash", Some(1_048_576)),
            ("moonshotai/Kimi-K2.7-Code", "Kimi K2.7 Code", Some(262_144)),
            ("Pro/zai-org/GLM-5.2", "GLM-5.2 (Pro)", Some(1_048_576)),
        ],
    },
    Retired {
        id: "aihubmix",
        name: "AiHubMix",
        url: "https://aihubmix.com/v1",
        models: &[
            ("claude-sonnet-4-5", "Claude Sonnet 4.5", Some(200_000)),
            ("claude-opus-4-5", "Claude Opus 4.5", Some(200_000)),
            ("gemini-3.5-flash", "Gemini 3.5 Flash", Some(1_048_576)),
        ],
    },
];

/// 无界面版的配置只写厂商 ID，撤下之后旧部署仍按原端点解析。
#[cfg(any(test, target_os = "linux"))]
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
            && vendor.preset_models.len() == self.models.len()
            && vendor
                .preset_models
                .iter()
                .zip(self.models)
                .all(|(saved, &(real_name, display_name, context_window))| {
                    saved.real_name == real_name
                        && saved.display_name.as_deref() == Some(display_name)
                        && saved.context_window == context_window
                })
    }
}

/// 处理配置里已撤下的内置厂商，返回有没有改动。启动时和导入备份后各跑一次。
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
    use crate::model::CategoryType;
    use crate::store::Store;

    /// 0.1.133 写进用户配置的全部内置厂商，由那一版的代码导出，不是照着上面的表抄的，
    /// 所以表里打错一个字，下面的升级测试就会红。
    const SHIPPED: &str = include_str!("testdata/vendors-v0.1.133.json");

    /// 拿这份配置走一遍真实的启动路径，返回升级后的内置厂商、自定义厂商和打开的配置。
    fn upgrade(tag: &str, config: AppConfig) -> (Vec<Vendor>, Vec<Vendor>, Store) {
        let dir = std::env::temp_dir().join(format!("synaroute_retired_{tag}_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("config.json");
        std::fs::write(&path, serde_json::to_vec(&config).unwrap()).unwrap();
        let store = Store::new_at(path, dir.join("secrets.enc")).unwrap();
        std::fs::remove_dir_all(&dir).ok();
        let (builtin, custom) = store.list_vendors().into_iter().partition(|v| v.builtin);
        (builtin, custom, store)
    }

    fn ids(vendors: &[Vendor]) -> Vec<&str> {
        vendors.iter().map(|vendor| vendor.id.as_str()).collect()
    }

    #[test]
    fn upgrading_from_0_1_133_leaves_exactly_the_current_list() {
        let vendors: Vec<Vendor> = serde_json::from_str(SHIPPED).unwrap();
        assert!(ids(&vendors).contains(&"openrouter"), "前置条件：旧清单里还有撤下的厂商");
        let (builtin, custom, _) = upgrade("clean", AppConfig { vendors, ..Default::default() });
        assert_eq!(ids(&builtin), ids(&Vendor::builtin_seed()));
        assert!(custom.is_empty(), "没用过也没改过的应当全部移除：{:?}", ids(&custom));
    }

    #[test]
    fn a_withdrawn_vendor_in_use_or_edited_stays_and_becomes_editable() {
        let mut vendors: Vec<Vendor> = serde_json::from_str(SHIPPED).unwrap();
        let groq = vendors.iter_mut().find(|vendor| vendor.id == "groq").unwrap();
        groq.preset_models[0].context_window = Some(65_536);
        let mut key = crate::service::tests::key(CategoryType::Codex);
        key.vendor = "openrouter".into();
        key.base_url = "https://openrouter.ai/api/v1".into();
        let config = AppConfig { vendors, keys: vec![key.clone()], ..Default::default() };
        let (builtin, custom, store) = upgrade("kept", config);

        assert_eq!(ids(&builtin), ids(&Vendor::builtin_seed()));
        assert_eq!(ids(&custom), ["openrouter", "groq"], "被 Key 用到的和改过的要留下");
        assert_eq!(custom[0].preset_models.len(), 5, "预设模型还在，编辑这条 Key 时仍能一键导入");
        let kept = store.get_key(&key.id).unwrap();
        assert_eq!((kept.vendor, kept.base_url, kept.enabled), (key.vendor, key.base_url, true));
    }

    /// 容器配置只写厂商 ID。升级后这些 ID 仍要解析到原来的地址，否则旧部署会启动失败。
    #[test]
    fn container_configs_still_resolve_withdrawn_vendors() {
        let current = Vendor::builtin_seed();
        let mut withdrawn: Vec<Vendor> = serde_json::from_str(SHIPPED).unwrap();
        withdrawn.retain(|old| !current.iter().any(|vendor| vendor.id == old.id));
        assert!(!withdrawn.is_empty(), "前置条件：旧清单里还有撤下的厂商");
        for old in &withdrawn {
            assert_eq!(
                old_endpoint(&old.id),
                Some((old.default_base_url.as_str(), old.default_protocol)),
                "{}",
                old.id
            );
        }
    }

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
        let mut key = crate::service::tests::key(CategoryType::Codex);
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
