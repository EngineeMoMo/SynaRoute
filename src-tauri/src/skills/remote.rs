use super::files::*;
use super::model::*;
use crate::error::{AppError, AppResult};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tempfile::TempDir;
use url::Url;

pub fn validate_repo(repo: &SkillRepo) -> AppResult<()> {
    let host = &repo.host;
    if host.len() > 253
        || host != &host.to_ascii_lowercase()
        || !host.contains('.')
        || host.split('.').any(|part| {
            part.is_empty()
                || part.starts_with('-')
                || part.ends_with('-')
                || !part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        })
        || host.parse::<std::net::IpAddr>().is_ok()
    {
        return Err(invalid("仓库 host 必须是 HTTPS GitHub/GitLab 域名"));
    }
    for part in repo
        .owner
        .split('/')
        .chain(std::iter::once(repo.name.as_str()))
    {
        safe_name(part)?;
        if !part
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
        {
            return Err(invalid("无效的仓库 owner/name"));
        }
    }
    if repo.name.contains('/')
        || (repo.host == "github.com" && (repo.owner.contains('/') || repo.owner.contains('.')))
    {
        return Err(invalid("无效的 GitHub 仓库坐标"));
    }
    if repo.branch.len() > 200 || (!repo.branch.is_empty() && relative_path(&repo.branch).is_err())
    {
        return Err(invalid("无效的仓库分支"));
    }
    Ok(())
}

fn endpoint(host: &str, parts: &[&str]) -> AppResult<Url> {
    let mut url =
        Url::parse(&format!("https://{host}")).map_err(|error| invalid(error.to_string()))?;
    url.path_segments_mut()
        .map_err(|_| invalid("无效的仓库 URL"))?
        .extend(parts);
    Ok(url)
}

pub fn archive_url(repo: &SkillRepo) -> AppResult<Url> {
    validate_repo(repo)?;
    if repo.branch.is_empty() {
        return Err(invalid("尚未解析仓库默认分支"));
    }
    if repo.host == "github.com" {
        endpoint(
            "codeload.github.com",
            &[&repo.owner, &repo.name, "zip", &repo.branch],
        )
    } else {
        let project = format!("{}/{}", repo.owner, repo.name);
        let mut url = endpoint(
            &repo.host,
            &[
                "api",
                "v4",
                "projects",
                &project,
                "repository",
                "archive.zip",
            ],
        )?;
        url.query_pairs_mut().append_pair("sha", &repo.branch);
        Ok(url)
    }
}

pub fn doc_url(source: &SkillSource) -> AppResult<String> {
    validate_repo(&source.repo)?;
    relative_path(&source.path)?;
    let repo = &source.repo;
    let mut parts: Vec<&str> = repo.owner.split('/').collect();
    parts.push(&repo.name);
    if repo.host != "github.com" {
        parts.push("-");
    }
    parts.extend(["blob", &repo.branch]);
    if !source.path.is_empty() {
        parts.extend(source.path.split('/'));
    }
    parts.push(MARKER);
    Ok(endpoint(&repo.host, &parts)?.to_string())
}

async fn download(url: Url, limit: usize) -> AppResult<Vec<u8>> {
    let initial_host = url.host_str().unwrap_or_default().to_string();
    let client = reqwest::Client::builder()
        .user_agent("SynaRoute-Skills/1.0")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::custom(move |attempt| {
            if attempt.previous().len() > 3 {
                return attempt.error("重定向次数过多");
            }
            let next = attempt.url();
            if next.scheme() != "https"
                || next.host_str() != Some(initial_host.as_str())
                || !next.username().is_empty()
                || next.password().is_some()
            {
                return attempt.error("拒绝跨主机或不安全重定向");
            }
            attempt.follow()
        }))
        .build()
        .map_err(|error| AppError::Other(error.to_string()))?;
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(|error| AppError::Other(format!("Skill 下载失败：{error}")))?
        .error_for_status()
        .map_err(|error| AppError::Other(format!("Skill 服务器返回错误：{error}")))?;
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err(invalid("Skill 下载超过大小限制"));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| AppError::Other(error.to_string()))?
    {
        if bytes.len().saturating_add(chunk.len()) > limit {
            return Err(invalid("Skill 下载超过大小限制"));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

pub struct Repository {
    pub _temp: TempDir,
    pub root: PathBuf,
    pub repo: SkillRepo,
}

pub async fn fetch_repo(mut repo: SkillRepo) -> AppResult<Repository> {
    validate_repo(&repo)?;
    if repo.branch.is_empty() {
        let url = if repo.host == "github.com" {
            endpoint("api.github.com", &["repos", &repo.owner, &repo.name])?
        } else {
            endpoint(
                &repo.host,
                &[
                    "api",
                    "v4",
                    "projects",
                    &format!("{}/{}", repo.owner, repo.name),
                ],
            )?
        };
        let value: serde_json::Value = serde_json::from_slice(&download(url, 1024 * 1024).await?)?;
        repo.branch = value
            .get("default_branch")
            .and_then(|value| value.as_str())
            .filter(|value| !value.is_empty())
            .ok_or_else(|| invalid("仓库未提供默认分支，请在仓库设置中指定分支"))?
            .to_string();
    }
    let bytes = download(archive_url(&repo)?, MAX_DOWNLOAD).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let temp = tempfile::tempdir()?;
        extract_zip(std::io::Cursor::new(bytes), temp.path())?;
        let entries = std::fs::read_dir(temp.path())?.collect::<Result<Vec<_>, _>>()?;
        let root = if entries.len() == 1 && entries[0].file_type()?.is_dir() {
            entries[0].path()
        } else {
            temp.path().to_path_buf()
        };
        Ok(Repository {
            _temp: temp,
            root,
            repo,
        })
    })
    .await
    .map_err(|error| AppError::Other(error.to_string()))?
}

pub fn discover(repository: &Repository) -> AppResult<Vec<DiscoverableSkill>> {
    find_skills(&repository.root)?
        .into_iter()
        .map(|path| {
            let (name, description) = metadata(&path)?;
            let relative = path
                .strip_prefix(&repository.root)
                .map_err(|_| invalid("仓库目录越界"))?
                .to_string_lossy()
                .replace('\\', "/");
            let directory = if relative.is_empty() {
                repository.repo.name.clone()
            } else {
                path.file_name().unwrap().to_string_lossy().to_string()
            };
            safe_name(&directory)?;
            let source = SkillSource {
                repo: repository.repo.clone(),
                path: relative,
            };
            Ok(DiscoverableSkill {
                key: format!("{}:{}", source.repo.key(), source.path),
                name,
                description,
                directory,
                readme_url: doc_url(&source)?,
                source,
                installs: None,
                search_hint: false,
            })
        })
        .collect()
}

type Cache = BTreeMap<String, (Instant, Vec<DiscoverableSkill>)>;

fn cache() -> &'static tokio::sync::Mutex<Cache> {
    static CACHE: OnceLock<tokio::sync::Mutex<Cache>> = OnceLock::new();
    CACHE.get_or_init(|| tokio::sync::Mutex::new(BTreeMap::new()))
}

pub async fn discover_repos(repos: Vec<SkillRepo>, refresh: bool) -> DiscoveryResult {
    let mut result = DiscoveryResult::default();
    for repo in repos.into_iter().filter(|repo| repo.enabled) {
        let key = repo.key();
        let cached = if refresh {
            None
        } else {
            cache()
                .lock()
                .await
                .get(&key)
                .filter(|(time, _)| time.elapsed() < Duration::from_secs(300))
                .map(|(_, skills)| skills.clone())
        };
        if let Some(skills) = cached {
            result.cached = true;
            result.skills.extend(skills);
            continue;
        }
        let found = match fetch_repo(repo).await {
            Ok(repository) => tauri::async_runtime::spawn_blocking(move || discover(&repository))
                .await
                .map_err(|error| AppError::Other(error.to_string()))
                .and_then(|result| result),
            Err(error) => Err(error),
        };
        match found {
            Ok(skills) => {
                let mut cache = cache().lock().await;
                cache.retain(|_, (time, _)| time.elapsed() < Duration::from_secs(300));
                if cache.len() >= 50 {
                    cache.clear();
                }
                cache.insert(key, (Instant::now(), skills.clone()));
                result.skills.extend(skills);
            }
            Err(error) => result.failures.push(OperationFailure {
                key,
                error: error.to_string(),
            }),
        }
    }
    result
        .skills
        .sort_by(|left, right| left.key.cmp(&right.key));
    result.skills.dedup_by(|left, right| left.key == right.key);
    result.total_count = result.skills.len();
    result
}

pub fn resolve_skill(
    repository: &Repository,
    skill: &DiscoverableSkill,
) -> AppResult<DiscoverableSkill> {
    let candidates = discover(repository)?;
    let mut matches = candidates.into_iter().filter(|candidate| {
        if skill.search_hint {
            candidate.directory == skill.directory
                || candidate.name == skill.name
                || candidate.name == skill.directory
        } else {
            candidate.source.path == skill.source.path
        }
    });
    let selected = matches
        .next()
        .ok_or_else(|| invalid("仓库中找不到对应 Skill；请刷新发现列表"))?;
    if matches.next().is_some() {
        return Err(invalid(
            "仓库中有多个匹配 Skill，请从仓库发现页选择确切目录",
        ));
    }
    Ok(selected)
}

#[derive(Deserialize)]
struct SearchResponse {
    skills: Vec<SearchSkill>,
    #[serde(default)]
    count: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchSkill {
    id: String,
    skill_id: String,
    name: String,
    source: String,
    #[serde(default)]
    installs: u64,
}

pub fn parse_search(bytes: &[u8], offset: usize) -> AppResult<DiscoveryResult> {
    let response: SearchResponse = serde_json::from_slice(bytes)?;
    let mut result = DiscoveryResult::default();
    for entry in response.skills {
        let converted = (|| -> AppResult<DiscoverableSkill> {
            let (owner, name) = entry
                .source
                .split_once('/')
                .ok_or_else(|| invalid("skills.sh 返回了无效仓库"))?;
            let repo = SkillRepo {
                host: "github.com".into(),
                owner: owner.into(),
                name: name.into(),
                branch: String::new(),
                enabled: true,
            };
            validate_repo(&repo)?;
            safe_name(&entry.skill_id)?;
            let url = endpoint(&repo.host, &[&repo.owner, &repo.name])?.to_string();
            Ok(DiscoverableSkill {
                key: entry.id.clone(),
                name: entry.name,
                description: None,
                directory: entry.skill_id.clone(),
                source: SkillSource {
                    repo,
                    path: entry.skill_id,
                },
                readme_url: url,
                installs: Some(entry.installs),
                search_hint: true,
            })
        })();
        match converted {
            Ok(skill) => result.skills.push(skill),
            Err(error) => result.failures.push(OperationFailure {
                key: entry.id,
                error: error.to_string(),
            }),
        }
    }
    result.total_count = response.count.max(offset + result.skills.len());
    Ok(result)
}

pub async fn search(query: String, limit: usize, offset: usize) -> AppResult<DiscoveryResult> {
    let query = query.trim();
    if query.chars().count() < 2
        || query.len() > 200
        || !(1..=100).contains(&limit)
        || offset > 10_000
    {
        return Err(invalid("搜索至少输入 2 个字符；每页 1–100 项"));
    }
    let mut url = endpoint("skills.sh", &["api", "search"])?;
    url.query_pairs_mut()
        .append_pair("q", query)
        .append_pair("limit", &limit.to_string())
        .append_pair("offset", &offset.to_string());
    parse_search(&download(url, 4 * 1024 * 1024).await?, offset)
}
