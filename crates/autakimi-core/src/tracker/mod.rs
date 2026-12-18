use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, RwLock};

use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::error::{CoreError, CoreResult};

pub const ANILIST_GRAPHQL_URL: &str = "https://graphql.anilist.co";
pub const ANISKIP_API_BASE: &str = "https://api.aniskip.com/v2/skip-times";
pub const MAX_CACHE_ENTRIES: usize = 200;

/// Simple bounded FIFO/LRU cache preventing unbounded memory growth.
#[derive(Debug, Clone)]
pub struct BoundedCache<K, V> {
    max_entries: usize,
    map: HashMap<K, V>,
    order: VecDeque<K>,
}

impl<K: Eq + std::hash::Hash + Clone, V: Clone> BoundedCache<K, V> {
    pub fn new(max_entries: usize) -> Self {
        Self {
            max_entries: max_entries.max(1),
            map: HashMap::new(),
            order: VecDeque::new(),
        }
    }

    pub fn get(&self, key: &K) -> Option<V> {
        self.map.get(key).cloned()
    }

    pub fn insert(&mut self, key: K, value: V) {
        if self.map.contains_key(&key) {
            self.order.retain(|k| k != &key);
        } else if self.map.len() >= self.max_entries {
            if let Some(oldest) = self.order.pop_front() {
                self.map.remove(&oldest);
            }
        }
        self.order.push_back(key.clone());
        self.map.insert(key, value);
    }

    pub fn len(&self) -> usize {
        self.map.len()
    }

    pub fn is_empty(&self) -> bool {
        self.map.is_empty()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkipInterval {
    pub start_time: f64,
    pub end_time: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EpisodeSkipTimes {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub op: Option<SkipInterval>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ed: Option<SkipInterval>,
    pub mal_id: u64,
}

#[derive(Debug, Clone, Deserialize)]
struct AniSkipResponse {
    found: Option<bool>,
    results: Option<Vec<AniSkipItem>>,
}

#[derive(Debug, Clone, Deserialize)]
struct AniSkipItem {
    #[serde(rename = "skipType")]
    skip_type: String,
    interval: Option<AniSkipInterval>,
}

#[derive(Debug, Clone, Deserialize)]
struct AniSkipInterval {
    #[serde(rename = "startTime")]
    start_time: f64,
    #[serde(rename = "endTime")]
    end_time: f64,
}

#[derive(Clone)]
pub struct TrackerClient {
    client: reqwest::Client,
    skip_cache: Arc<RwLock<BoundedCache<String, Option<EpisodeSkipTimes>>>>,
}

impl TrackerClient {
    pub fn new(client: reqwest::Client) -> Self {
        Self {
            client,
            skip_cache: Arc::new(RwLock::new(BoundedCache::new(MAX_CACHE_ENTRIES))),
        }
    }

    /// Queries AniSkip for OP/ED intervals.
    ///
    /// Only authoritative responses (200 OK or 404 Not Found) are cached; transient
    /// network/5xx errors are never cached permanently.
    pub async fn get_skip_times(
        &self,
        mal_id: u64,
        episode: u32,
    ) -> CoreResult<Option<EpisodeSkipTimes>> {
        let key = format!("{mal_id}:{episode}");
        if let Some(cached) = self
            .skip_cache
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .get(&key)
        {
            return Ok(cached);
        }

        let url = format!("{ANISKIP_API_BASE}/{mal_id}/{episode}?types=op&types=ed");
        let resp = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| CoreError::InvalidInput(format!("AniSkip request failed: {e}")))?;

        let status = resp.status();
        if status == reqwest::StatusCode::NOT_FOUND {
            self.skip_cache
                .write()
                .unwrap_or_else(|p| p.into_inner())
                .insert(key, None);
            return Ok(None);
        }

        if !status.is_success() {
            // Do NOT cache transient 5xx / 429 / error responses
            return Err(CoreError::InvalidInput(format!(
                "AniSkip HTTP error: {status}"
            )));
        }

        let data: AniSkipResponse = resp
            .json()
            .await
            .map_err(|e| CoreError::InvalidInput(format!("Invalid AniSkip JSON: {e}")))?;

        let result = parse_aniskip_response(mal_id, data);
        self.skip_cache
            .write()
            .unwrap_or_else(|p| p.into_inner())
            .insert(key, result.clone());
        Ok(result)
    }

    /// Executes an AniList GraphQL query/mutation with an optional bearer token.
    pub async fn anilist_graphql(
        &self,
        query: &str,
        variables: serde_json::Value,
        bearer_token: Option<&str>,
    ) -> CoreResult<serde_json::Value> {
        let mut req = self.client.post(ANILIST_GRAPHQL_URL).json(&json!({
            "query": query,
            "variables": variables
        }));

        if let Some(token) = bearer_token.filter(|t| !t.trim().is_empty()) {
            req = req.bearer_auth(token.trim());
        }

        let resp = req
            .send()
            .await
            .map_err(|e| CoreError::InvalidInput(format!("AniList request failed: {e}")))?;

        if !resp.status().is_success() {
            return Err(CoreError::InvalidInput(format!(
                "AniList HTTP error: {}",
                resp.status()
            )));
        }

        let body: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| CoreError::InvalidInput(format!("Invalid AniList JSON: {e}")))?;
        Ok(body)
    }
}

fn parse_aniskip_response(mal_id: u64, data: AniSkipResponse) -> Option<EpisodeSkipTimes> {
    if data.found == Some(false) {
        return None;
    }
    let results = data.results?;
    let mut op = None;
    let mut ed = None;

    for item in results {
        let Some(iv) = item.interval else { continue };
        let parsed = SkipInterval {
            start_time: iv.start_time,
            end_time: iv.end_time,
        };
        match item.skip_type.as_str() {
            "op" if op.is_none() => op = Some(parsed),
            "ed" if ed.is_none() => ed = Some(parsed),
            _ => {}
        }
    }

    if op.is_none() && ed.is_none() {
        return None;
    }

    Some(EpisodeSkipTimes { op, ed, mal_id })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_cache_evicts_oldest_entry() {
        let mut cache = BoundedCache::new(2);
        cache.insert("k1", 1);
        cache.insert("k2", 2);
        cache.insert("k3", 3);
        assert_eq!(cache.len(), 2);
        assert_eq!(cache.get(&"k1"), None);
        assert_eq!(cache.get(&"k2"), Some(2));
        assert_eq!(cache.get(&"k3"), Some(3));
    }

    #[test]
    fn parses_aniskip_op_and_ed_intervals() {
        let resp = AniSkipResponse {
            found: Some(true),
            results: Some(vec![
                AniSkipItem {
                    skip_type: "op".into(),
                    interval: Some(AniSkipInterval {
                        start_time: 10.0,
                        end_time: 100.0,
                    }),
                },
                AniSkipItem {
                    skip_type: "ed".into(),
                    interval: Some(AniSkipInterval {
                        start_time: 1300.0,
                        end_time: 1390.0,
                    }),
                },
            ]),
        };

        let parsed = parse_aniskip_response(21, resp).unwrap();
        assert_eq!(parsed.mal_id, 21);
        assert_eq!(parsed.op.unwrap().start_time, 10.0);
        assert_eq!(parsed.ed.unwrap().end_time, 1390.0);
    }
}
