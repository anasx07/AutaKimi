use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use rquickjs::{Context, Function, Runtime};
use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::error::{CoreError, CoreResult};
use crate::security::ssrf::validate_public_url;

pub const DEFAULT_MEMORY_LIMIT_BYTES: usize = 64 * 1024 * 1024; // 64 MB
pub const DEFAULT_STACK_LIMIT_BYTES: usize = 2 * 1024 * 1024; // 2 MB
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone)]
pub struct RuntimeOptions {
    pub memory_limit_bytes: usize,
    pub timeout: Duration,
    /// Optional domain allowlist (if non-empty, `fetch` only allows these hosts or subdomains).
    pub allowed_hosts: Vec<String>,
}

impl Default for RuntimeOptions {
    fn default() -> Self {
        Self {
            memory_limit_bytes: DEFAULT_MEMORY_LIMIT_BYTES,
            timeout: DEFAULT_TIMEOUT,
            allowed_hosts: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SelectedElement {
    html: String,
    text: String,
    attrs: HashMap<String, String>,
}

fn native_select(html: String, selector: String) -> String {
    let document = Html::parse_document(&html);
    let Ok(sel) = Selector::parse(&selector) else {
        return "[]".to_string();
    };

    let elements: Vec<SelectedElement> = document
        .select(&sel)
        .map(|el| {
            let mut attrs = HashMap::new();
            for (name, value) in el.value().attrs() {
                attrs.insert(name.to_string(), value.to_string());
            }
            SelectedElement {
                html: el.inner_html(),
                text: el.text().collect::<Vec<_>>().join(""),
                attrs,
            }
        })
        .collect();

    serde_json::to_string(&elements).unwrap_or_else(|_| "[]".to_string())
}

const CHEERIO_SHIM_JS: &str = r#"
(function() {
  function makeCollection(items) {
    var col = {
      _items: items || [],
      length: (items || []).length,
      attr: function(name) {
        if (!this._items.length) return undefined;
        var a = this._items[0].attrs;
        return a && Object.prototype.hasOwnProperty.call(a, name) ? a[name] : undefined;
      },
      text: function() {
        return this._items.map(function(it) { return it.text || ""; }).join("");
      },
      html: function() {
        return this._items.length ? (this._items[0].html || "") : "";
      },
      first: function() {
        return makeCollection(this._items.length ? [this._items[0]] : []);
      },
      last: function() {
        return makeCollection(this._items.length ? [this._items[this._items.length - 1]] : []);
      },
      eq: function(i) {
        var idx = i < 0 ? this._items.length + i : i;
        return makeCollection(idx >= 0 && idx < this._items.length ? [this._items[idx]] : []);
      },
      each: function(fn) {
        for (var i = 0; i < this._items.length; i++) {
          var res = fn.call(this._items[i], i, this._items[i]);
          if (res === false) break;
        }
        return this;
      },
      find: function(sel) {
        var out = [];
        for (var i = 0; i < this._items.length; i++) {
          var raw = __native_select("<div>" + (this._items[i].html || "") + "</div>", sel);
          var parsed = JSON.parse(raw);
          for (var j = 0; j < parsed.length; j++) out.push(parsed[j]);
        }
        return makeCollection(out);
      },
      map: function(fn) {
        var out = [];
        for (var i = 0; i < this._items.length; i++) {
          out.push(fn.call(this._items[i], i, this._items[i]));
        }
        return out;
      }
    };
    return col;
  }

  globalThis.cheerio = {
    load: function(html) {
      var doc = String(html || "");
      var $ = function(selectorOrEl) {
        if (typeof selectorOrEl === "string") {
          var raw = __native_select(doc, selectorOrEl);
          return makeCollection(JSON.parse(raw));
        }
        if (selectorOrEl && typeof selectorOrEl === "object" && "html" in selectorOrEl) {
          return makeCollection([selectorOrEl]);
        }
        return makeCollection([]);
      };
      $.html = function() { return doc; };
      return $;
    }
  };

  globalThis.console = {
    log: function() {},
    warn: function() {},
    error: function() {},
    info: function() {}
  };

  globalThis.fetch = function(url, init) {
    init = init || {};
    var method = String(init.method || "GET").toUpperCase();
    var body = init.body != null ? String(init.body) : "";
    var headersJson = init.headers ? JSON.stringify(init.headers) : "{}";
    var raw = __native_fetch(String(url), method, body, headersJson);
    var res = JSON.parse(raw);
    if (res.error) {
      return Promise.reject(new Error(res.error));
    }
    return Promise.resolve({
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      url: res.url,
      text: function() { return Promise.resolve(res.body); },
      json: function() { return Promise.resolve(JSON.parse(res.body)); },
      headers: {
        get: function(k) {
          var key = String(k || "").toLowerCase();
          return res.headers[key] !== undefined ? res.headers[key] : null;
        }
      }
    });
  };
})();
"#;

fn is_host_allowed(host: &str, allowed_hosts: &[String]) -> bool {
    if allowed_hosts.is_empty() {
        return true;
    }
    let lc = host.to_ascii_lowercase();
    allowed_hosts.iter().any(|allowed| {
        let a = allowed.to_ascii_lowercase();
        lc == a || lc.ends_with(&format!(".{a}"))
    })
}

/// Executes untrusted extension JavaScript inside an isolated QuickJS sandbox
/// with memory/stack limits, execution timeout, native `cheerio.load` backed by
/// Rust `scraper`, and SSRF-guarded `fetch`.
pub async fn execute_extension_js(
    code: String,
    params: Value,
    options: RuntimeOptions,
) -> CoreResult<Value> {
    let handle = tokio::runtime::Handle::current();
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| CoreError::InvalidInput(format!("Failed creating sandbox HTTP client: {e}")))?;

    tokio::task::spawn_blocking(move || {
        let runtime = Runtime::new()
            .map_err(|e| CoreError::InvalidInput(format!("Failed creating QuickJS runtime: {e}")))?;
        runtime.set_memory_limit(options.memory_limit_bytes);
        runtime.set_max_stack_size(DEFAULT_STACK_LIMIT_BYTES);

        let deadline = Instant::now() + options.timeout;
        runtime.set_interrupt_handler(Some(Box::new(move || Instant::now() >= deadline)));

        let context = Context::full(&runtime)
            .map_err(|e| CoreError::InvalidInput(format!("Failed creating QuickJS context: {e}")))?;

        let allowed_hosts = Arc::new(options.allowed_hosts);
        let params_json = serde_json::to_string(&params)?;

        let result_json: String = context.with(|ctx| -> CoreResult<String> {
            let globals = ctx.globals();

            globals
                .set(
                    "__native_select",
                    Function::new(ctx.clone(), native_select)
                        .map_err(|e| CoreError::InvalidInput(e.to_string()))?,
                )
                .map_err(|e| CoreError::InvalidInput(e.to_string()))?;

            let allowed_clone = allowed_hosts.clone();
            let client_clone = client.clone();
            let handle_clone = handle.clone();
            globals
                .set(
                    "__native_fetch",
                    Function::new(
                        ctx.clone(),
                        move |url: String, method: String, body: String, headers_json: String| {
                            let parsed = match validate_public_url(&url) {
                                Ok(u) => u,
                                Err(e) => {
                                    return json!({ "error": e.to_string() }).to_string();
                                }
                            };

                            if let Some(host) = parsed.host_str() {
                                if !is_host_allowed(host, &allowed_clone) {
                                    return json!({
                                        "error": format!("Security Exception: host \"{host}\" not allowed")
                                    })
                                    .to_string();
                                }
                            }

                            let req_method = reqwest::Method::from_bytes(method.as_bytes())
                                .unwrap_or(reqwest::Method::GET);
                            let mut hmap = HeaderMap::new();
                            if let Ok(parsed_headers) =
                                serde_json::from_str::<HashMap<String, String>>(&headers_json)
                            {
                                for (k, v) in parsed_headers {
                                    if let (Ok(name), Ok(val)) = (
                                        HeaderName::from_bytes(k.as_bytes()),
                                        HeaderValue::from_str(&v),
                                    ) {
                                        hmap.insert(name, val);
                                    }
                                }
                            }

                            let res = handle_clone.block_on(async {
                                let mut req = client_clone
                                    .request(req_method, parsed.clone())
                                    .headers(hmap);
                                if !body.is_empty() {
                                    req = req.body(body);
                                }
                                req.send().await
                            });

                            match res {
                                Ok(resp) => {
                                    let status = resp.status().as_u16();
                                    let final_url = resp.url().to_string();
                                    let mut resp_headers = HashMap::new();
                                    for (k, v) in resp.headers() {
                                        if let Ok(s) = v.to_str() {
                                            resp_headers.insert(k.as_str().to_lowercase(), s.to_string());
                                        }
                                    }
                                    let text = handle_clone
                                        .block_on(resp.text())
                                        .unwrap_or_default();
                                    json!({
                                        "status": status,
                                        "url": final_url,
                                        "headers": resp_headers,
                                        "body": text
                                    })
                                    .to_string()
                                }
                                Err(e) => json!({ "error": e.to_string() }).to_string(),
                            }
                        },
                    )
                    .map_err(|e| CoreError::InvalidInput(e.to_string()))?,
                )
                .map_err(|e| CoreError::InvalidInput(e.to_string()))?;

            ctx.eval::<(), _>(CHEERIO_SHIM_JS)
                .map_err(|e| CoreError::InvalidInput(format!("Failed initializing shim: {e}")))?;

            let wrapped = format!(
                r#"(function() {{
                    var params = {params_json};
                    var __result = (function() {{
                        {code}
                    }})();
                    return JSON.stringify(__result === undefined ? null : __result);
                }})()"#
            );

            let out: String = ctx
                .eval(wrapped)
                .map_err(|e| CoreError::InvalidInput(format!("Extension execution error: {e}")))?;
            Ok(out)
        })?;

        let parsed: Value = serde_json::from_str(&result_json)?;
        Ok(parsed)
    })
    .await
    .map_err(|e| CoreError::InvalidInput(format!("Sandbox thread error: {e}")))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn parses_html_with_cheerio_shim_inside_quickjs() {
        let code = r#"
            const $ = cheerio.load('<div class="list"><a class="item" href="/m/1">One Piece</a><a class="item" href="/m/2">Naruto</a></div>');
            const items = [];
            $('.list .item').each((i, el) => {
                items.push({ title: $(el).text(), href: $(el).attr('href') });
            });
            return { items, count: items.length };
        "#;

        let out = execute_extension_js(code.into(), json!({}), RuntimeOptions::default())
            .await
            .unwrap();
        assert_eq!(out["count"], 2);
        assert_eq!(out["items"][0]["title"], "One Piece");
        assert_eq!(out["items"][1]["href"], "/m/2");
    }

    #[tokio::test]
    async fn blocks_node_globals_and_infinite_loops() {
        let escape_code = r#"
            return {
                hasRequire: typeof require !== 'undefined',
                hasProcess: typeof process !== 'undefined',
                hasFs: typeof fs !== 'undefined'
            };
        "#;
        let out = execute_extension_js(escape_code.into(), json!({}), RuntimeOptions::default())
            .await
            .unwrap();
        assert_eq!(out["hasRequire"], false);
        assert_eq!(out["hasProcess"], false);
        assert_eq!(out["hasFs"], false);

        let loop_res = execute_extension_js(
            "while (true) {}".into(),
            json!({}),
            RuntimeOptions {
                timeout: Duration::from_millis(120),
                ..RuntimeOptions::default()
            },
        )
        .await;
        assert!(loop_res.is_err());
    }
}
