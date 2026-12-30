use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc};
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

pub type HtmlFallbackFuture =
    std::pin::Pin<Box<dyn std::future::Future<Output = Option<String>> + Send>>;
pub type HtmlFallbackFn = Arc<dyn Fn(String) -> HtmlFallbackFuture + Send + Sync>;

#[derive(Debug, Clone)]
pub struct WebviewFetchResponse {
    pub status: u16,
    pub body: String,
    pub content_type: Option<String>,
}

pub type PostFallbackFuture =
    std::pin::Pin<Box<dyn std::future::Future<Output = Option<WebviewFetchResponse>> + Send>>;
pub type PostFallbackFn =
    Arc<dyn Fn(String, String, HashMap<String, String>) -> PostFallbackFuture + Send + Sync>;

#[derive(Clone)]
pub struct RuntimeOptions {
    pub memory_limit_bytes: usize,
    pub timeout: Duration,
    /// Optional domain allowlist (if non-empty, `fetch` only allows these hosts or subdomains).
    pub allowed_hosts: Vec<String>,
    /// Optional per-domain Cookie headers (e.g. `cf_clearance=...` captured from WebView bypass).
    pub cookies: HashMap<String, String>,
    /// Optional User-Agent override (used to match WebView UA when replaying CF cookies).
    pub user_agent: Option<String>,
    /// Optional cancellation flag checked by the QuickJS interrupt handler and fetch loop.
    pub cancel_flag: Option<Arc<AtomicBool>>,
    /// Optional collector populated with URLs that returned a Cloudflare challenge response.
    pub cf_challenges: Option<Arc<std::sync::Mutex<Vec<String>>>>,
    /// Optional Mihon-style real WebView HTML fallback invoked ONLY when a GET request
    /// hits a Cloudflare 403/503 challenge (never used for normal 200 responses).
    pub cf_html_fallback: Option<HtmlFallbackFn>,
    /// Optional direct WebView HTML fast-path for hosts already known to require WebView2
    /// (skips wasted `reqwest` 403 round-trips; returns `None` for non-CF hosts).
    pub cf_html_direct: Option<HtmlFallbackFn>,
    /// Optional real WebView POST fallback invoked ONLY when a POST request (e.g.
    /// `admin-ajax.php`, `/api/...`) hits a Cloudflare 403/503 challenge.
    pub cf_post_fallback: Option<PostFallbackFn>,
}

impl std::fmt::Debug for RuntimeOptions {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RuntimeOptions")
            .field("memory_limit_bytes", &self.memory_limit_bytes)
            .field("timeout", &self.timeout)
            .field("allowed_hosts", &self.allowed_hosts)
            .field("has_cookies", &!self.cookies.is_empty())
            .field("has_user_agent", &self.user_agent.is_some())
            .field("has_cancel_flag", &self.cancel_flag.is_some())
            .field("has_cf_challenges", &self.cf_challenges.is_some())
            .field("has_cf_html_fallback", &self.cf_html_fallback.is_some())
            .field("has_cf_html_direct", &self.cf_html_direct.is_some())
            .field("has_cf_post_fallback", &self.cf_post_fallback.is_some())
            .finish()
    }
}

impl Default for RuntimeOptions {
    fn default() -> Self {
        Self {
            memory_limit_bytes: DEFAULT_MEMORY_LIMIT_BYTES,
            timeout: DEFAULT_TIMEOUT,
            allowed_hosts: Vec::new(),
            cookies: HashMap::new(),
            user_agent: None,
            cancel_flag: None,
            cf_challenges: None,
            cf_html_fallback: None,
            cf_html_direct: None,
            cf_post_fallback: None,
        }
    }
}

/// Detects whether an HTTP response is a Cloudflare challenge page (403/503).
pub fn is_cloudflare_challenge(
    status: u16,
    headers: &HashMap<String, String>,
    body: &str,
) -> bool {
    if status != 403 && status != 503 {
        return false;
    }
    if headers
        .get("cf-mitigated")
        .is_some_and(|v| v.to_ascii_lowercase().contains("challenge"))
    {
        return true;
    }
    if body.contains("Just a moment...")
        || body.contains("challenges.cloudflare.com")
        || body.contains("_cf_chl_opt")
        || body.contains("cf-browser-verification")
    {
        return true;
    }
    // Also catch Cloudflare-served 403/503 responses where the body uses a localized/custom challenge template
    headers
        .get("server")
        .is_some_and(|v| v.to_ascii_lowercase().contains("cloudflare"))
        && headers.contains_key("cf-ray")
}

/// Looks up a Cookie header for `host`, matching exact domain or any parent suffix
/// (e.g. `api.example.com` matches a cookie stored under `example.com`).
pub fn lookup_cookie_for_host<'a>(
    cookies: &'a HashMap<String, String>,
    host: &str,
) -> Option<&'a str> {
    if cookies.is_empty() {
        return None;
    }
    let lc = host.to_ascii_lowercase();
    let trimmed = lc.trim_start_matches('.');
    if let Some(v) = cookies.get(trimmed) {
        return Some(v.as_str());
    }
    let mut best: Option<(&str, &str)> = None;
    for (domain, value) in cookies {
        let d = domain.trim_start_matches('.').to_ascii_lowercase();
        if !d.is_empty()
            && (trimmed == d || trimmed.ends_with(&format!(".{d}")))
            && best.is_none_or(|(prev_d, _)| d.len() > prev_d.len())
        {
            best = Some((domain.as_str(), value.as_str()));
        }
    }
    best.map(|(_, v)| v)
}

const DEFAULT_SANDBOX_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AncestorNode {
    tag: String,
    attrs: HashMap<String, String>,
    #[serde(rename = "nodeType")]
    node_type: u8,
    html: String,
    text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SelectedElement {
    tag: String,
    html: String,
    text: String,
    attrs: HashMap<String, String>,
    #[serde(rename = "nodeType")]
    node_type: u8,
    #[serde(default)]
    contents: Vec<ContentNode>,
    #[serde(default)]
    ancestors: Vec<AncestorNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ContentNode {
    tag: String,
    #[serde(rename = "nodeType")]
    node_type: u8,
    text: String,
    html: String,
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
            let contents = el
                .children()
                .filter_map(|child| match child.value() {
                    scraper::Node::Text(t) => Some(ContentNode {
                        tag: String::new(),
                        node_type: 3,
                        text: t.text.to_string(),
                        html: String::new(),
                        attrs: HashMap::new(),
                    }),
                    scraper::Node::Element(e) => {
                        let mut c_attrs = HashMap::new();
                        for (k, v) in e.attrs() {
                            c_attrs.insert(k.to_string(), v.to_string());
                        }
                        let child_el = scraper::ElementRef::wrap(child);
                        Some(ContentNode {
                            tag: e.name().to_ascii_lowercase(),
                            node_type: 1,
                            text: child_el
                                .map(|r| r.text().collect::<Vec<_>>().join(""))
                                .unwrap_or_default(),
                            html: child_el.map(|r| r.inner_html()).unwrap_or_default(),
                            attrs: c_attrs,
                        })
                    }
                    _ => None,
                })
                .collect();

            let ancestors: Vec<AncestorNode> = el
                .ancestors()
                .take(24)
                .filter_map(|anc| {
                    let anc_el = scraper::ElementRef::wrap(anc)?;
                    let tag = anc_el.value().name().to_ascii_lowercase();
                    let mut a_attrs = HashMap::new();
                    for (k, v) in anc_el.value().attrs() {
                        a_attrs.insert(k.to_string(), v.to_string());
                    }
                    Some(AncestorNode {
                        tag,
                        attrs: a_attrs,
                        node_type: 1,
                        html: String::new(),
                        text: String::new(),
                    })
                })
                .collect();

            SelectedElement {
                tag: el.value().name().to_ascii_lowercase(),
                html: el.inner_html(),
                text: el.text().collect::<Vec<_>>().join(""),
                attrs,
                node_type: 1,
                contents,
                ancestors,
            }
        })
        .collect();

    serde_json::to_string(&elements).unwrap_or_else(|_| "[]".to_string())
}

fn native_parse_url(raw: String, base: String) -> String {
    let parsed = if base.is_empty() {
        url::Url::parse(&raw)
    } else {
        url::Url::parse(&base).and_then(|b| b.join(&raw))
    };
    match parsed {
        Ok(u) => {
            let origin = if let Some(host) = u.host_str() {
                match u.port() {
                    Some(p) => format!("{}://{}:{}", u.scheme(), host, p),
                    None => format!("{}://{}", u.scheme(), host),
                }
            } else {
                String::new()
            };
            let host = match (u.host_str(), u.port()) {
                (Some(h), Some(p)) => format!("{h}:{p}"),
                (Some(h), None) => h.to_string(),
                _ => String::new(),
            };
            let search = u
                .query()
                .map(|q| format!("?{q}"))
                .unwrap_or_default();
            let hash = u
                .fragment()
                .map(|f| format!("#{f}"))
                .unwrap_or_default();
            json!({
                "href": u.as_str(),
                "origin": origin,
                "protocol": format!("{}:", u.scheme()),
                "host": host,
                "hostname": u.host_str().unwrap_or(""),
                "port": u.port().map(|p| p.to_string()).unwrap_or_default(),
                "pathname": u.path(),
                "search": search,
                "hash": hash
            })
            .to_string()
        }
        Err(e) => json!({ "error": e.to_string() }).to_string(),
    }
}

const CHEERIO_SHIM_JS: &str = r#"
(function() {
  function matchesSimple(node, simpleSel) {
    if (!node || node.nodeType !== 1) return false;
    var s = simpleSel.trim();
    if (!s) return false;
    if (s === "*") return true;
    var attrs = node.attrs || {};
    var tag = (node.tag || "").toLowerCase();
    var classes = (attrs["class"] || "").split(/\s+/).filter(Boolean);
    var id = attrs["id"] || "";

    // Extract attribute predicates [name], [name="val"], [name*="val"], etc.
    var attrRe = /\[([^\]=~*^$|]+)(?:([*^$|~]?=)["']?([^"'\]]*)["']?)?\]/g;
    var m;
    while ((m = attrRe.exec(s)) !== null) {
      var aName = m[1].trim();
      var op = m[2];
      var expected = m[3];
      var hasAttr = Object.prototype.hasOwnProperty.call(attrs, aName);
      if (!hasAttr) return false;
      var actual = String(attrs[aName] || "");
      if (op === "=" && actual !== expected) return false;
      if (op === "*=" && actual.indexOf(expected) === -1) return false;
      if (op === "^=" && actual.indexOf(expected) !== 0) return false;
      if (op === "$=" && actual.slice(-expected.length) !== expected) return false;
    }
    var rest = s.replace(attrRe, "");
    // Check tag prefix
    var tagMatch = rest.match(/^[a-zA-Z0-9_-]+/);
    if (tagMatch && tagMatch[0].toLowerCase() !== tag) return false;
    // Check #id tokens
    var idRe = /#([a-zA-Z0-9_-]+)/g;
    while ((m = idRe.exec(rest)) !== null) {
      if (id !== m[1]) return false;
    }
    // Check .class tokens
    var clsRe = /\.([a-zA-Z0-9_-]+)/g;
    while ((m = clsRe.exec(rest)) !== null) {
      if (classes.indexOf(m[1]) === -1) return false;
    }
    return true;
  }

  function matchesSelector(node, selector) {
    if (!node || !selector) return false;
    var parts = String(selector).split(",");
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) continue;
      // For descendant selectors like "header a", check the rightmost compound selector
      var tokens = part.split(/\s+/);
      if (matchesSimple(node, tokens[tokens.length - 1])) return true;
    }
    return false;
  }

  function makeCollection(items) {
    var list = items || [];
    var col = {
      _items: list,
      length: list.length,
      attr: function(name) {
        if (!this._items.length) return undefined;
        var a = this._items[0].attrs;
        return a && Object.prototype.hasOwnProperty.call(a, name) ? a[name] : undefined;
      },
      prop: function(name) { return this.attr(name); },
      data: function(name) { return this.attr("data-" + name); },
      hasClass: function(cls) {
        var c = this.attr("class") || "";
        return c.split(/\s+/).indexOf(cls) !== -1;
      },
      is: function(selOrFn) {
        if (typeof selOrFn === "function") {
          for (var i = 0; i < this._items.length; i++) {
            if (selOrFn.call(this._items[i], i, this._items[i])) return true;
          }
          return false;
        }
        for (var j = 0; j < this._items.length; j++) {
          if (matchesSelector(this._items[j], selOrFn)) return true;
        }
        return false;
      },
      closest: function(sel) {
        var out = [];
        for (var i = 0; i < this._items.length; i++) {
          var item = this._items[i];
          if (matchesSelector(item, sel)) {
            out.push(item);
            continue;
          }
          var ancs = item.ancestors || [];
          for (var j = 0; j < ancs.length; j++) {
            if (matchesSelector(ancs[j], sel)) {
              out.push(ancs[j]);
              break;
            }
          }
        }
        return makeCollection(out);
      },
      parent: function(sel) {
        var out = [];
        for (var i = 0; i < this._items.length; i++) {
          var ancs = this._items[i].ancestors || [];
          if (ancs.length && (!sel || matchesSelector(ancs[0], sel))) {
            out.push(ancs[0]);
          }
        }
        return makeCollection(out);
      },
      parents: function(sel) {
        var out = [];
        for (var i = 0; i < this._items.length; i++) {
          var ancs = this._items[i].ancestors || [];
          for (var j = 0; j < ancs.length; j++) {
            if (!sel || matchesSelector(ancs[j], sel)) out.push(ancs[j]);
          }
        }
        return makeCollection(out);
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
      get: function(i) {
        if (i === undefined) return this._items.slice();
        var idx = i < 0 ? this._items.length + i : i;
        return this._items[idx];
      },
      toArray: function() {
        return this._items.slice();
      },
      each: function(fn) {
        for (var i = 0; i < this._items.length; i++) {
          var res = fn.call(this._items[i], i, this._items[i]);
          if (res === false) break;
        }
        return this;
      },
      contents: function() {
        var out = [];
        for (var i = 0; i < this._items.length; i++) {
          var c = this._items[i].contents || [];
          for (var j = 0; j < c.length; j++) out.push(c[j]);
        }
        return makeCollection(out);
      },
      children: function(sel) {
        var out = [];
        for (var i = 0; i < this._items.length; i++) {
          if (sel) {
            var raw = __native_select("<div>" + (this._items[i].html || "") + "</div>", sel);
            var parsed = JSON.parse(raw);
            for (var j = 0; j < parsed.length; j++) out.push(parsed[j]);
          } else {
            var c = this._items[i].contents || [];
            for (var k = 0; k < c.length; k++) {
              if (c[k].nodeType === 1) out.push(c[k]);
            }
          }
        }
        return makeCollection(out);
      },
      filter: function(fnOrSel) {
        var out = [];
        if (typeof fnOrSel === "function") {
          for (var i = 0; i < this._items.length; i++) {
            if (fnOrSel.call(this._items[i], i, this._items[i])) {
              out.push(this._items[i]);
            }
          }
        } else if (typeof fnOrSel === "string") {
          for (var j = 0; j < this._items.length; j++) {
            if (matchesSelector(this._items[j], fnOrSel)) out.push(this._items[j]);
          }
        }
        return makeCollection(out);
      },
      not: function(fnOrSel) {
        var out = [];
        if (typeof fnOrSel === "function") {
          for (var i = 0; i < this._items.length; i++) {
            if (!fnOrSel.call(this._items[i], i, this._items[i])) {
              out.push(this._items[i]);
            }
          }
        } else if (typeof fnOrSel === "string") {
          for (var j = 0; j < this._items.length; j++) {
            if (!matchesSelector(this._items[j], fnOrSel)) out.push(this._items[j]);
          }
        } else {
          out = this._items.slice();
        }
        return makeCollection(out);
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
          var val = fn.call(this._items[i], i, this._items[i]);
          if (val !== null && val !== undefined) out.push(val);
        }
        return makeCollection(out);
      }
    };
    for (var idx = 0; idx < list.length; idx++) {
      col[idx] = list[idx];
    }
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
        if (selectorOrEl && typeof selectorOrEl === "object" && ("html" in selectorOrEl || "text" in selectorOrEl)) {
          return makeCollection([selectorOrEl]);
        }
        return makeCollection([]);
      };
      $.html = function() { return doc; };
      return $;
    }
  };

  function formatConsoleArg(arg) {
    if (typeof arg === "string") return arg;
    try {
      var s = JSON.stringify(arg);
      return s !== undefined ? s : String(arg);
    } catch (_) {
      return String(arg);
    }
  }
  function makeConsoleFn(level) {
    return function() {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) {
        parts.push(formatConsoleArg(arguments[i]));
      }
      try { __native_console(level, parts.join(" ")); } catch (_) {}
    };
  }
  globalThis.console = {
    log: makeConsoleFn("log"),
    warn: makeConsoleFn("warn"),
    error: makeConsoleFn("error"),
    info: makeConsoleFn("info")
  };

  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  globalThis.btoa = function(input) {
    var str = String(input);
    var out = "";
    for (var i = 0; i < str.length; i += 3) {
      var a = str.charCodeAt(i) & 0xff;
      var hasB = i + 1 < str.length;
      var hasC = i + 2 < str.length;
      var b = hasB ? str.charCodeAt(i + 1) & 0xff : 0;
      var c = hasC ? str.charCodeAt(i + 2) & 0xff : 0;
      var n = (a << 16) | (b << 8) | c;
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (hasB ? B64[(n >> 6) & 63] : "=") + (hasC ? B64[n & 63] : "=");
    }
    return out;
  };
  globalThis.atob = function(input) {
    var str = String(input).replace(/[\r\n\s=]+$/g, "").replace(/[\r\n\s]/g, "");
    var out = "";
    for (var i = 0; i < str.length; i += 4) {
      var c1 = B64.indexOf(str[i]);
      var c2 = B64.indexOf(str[i + 1]);
      var c3 = i + 2 < str.length ? B64.indexOf(str[i + 2]) : -1;
      var c4 = i + 3 < str.length ? B64.indexOf(str[i + 3]) : -1;
      var n = (c1 << 18) | (c2 << 12) | ((c3 > -1 ? c3 : 0) << 6) | (c4 > -1 ? c4 : 0);
      out += String.fromCharCode((n >> 16) & 0xff);
      if (c3 > -1) out += String.fromCharCode((n >> 8) & 0xff);
      if (c4 > -1) out += String.fromCharCode(n & 0xff);
    }
    return out;
  };

  class URLSearchParams {
    constructor(init) {
      this._entries = [];
      if (typeof init === "string") {
        var s = init.charAt(0) === "?" ? init.slice(1) : init;
        if (s) {
          var pairs = s.split("&");
          for (var i = 0; i < pairs.length; i++) {
            var eq = pairs[i].indexOf("=");
            var k = eq >= 0 ? pairs[i].slice(0, eq) : pairs[i];
            var v = eq >= 0 ? pairs[i].slice(eq + 1) : "";
            this._entries.push([decodeURIComponent(k.replace(/\+/g, " ")), decodeURIComponent(v.replace(/\+/g, " "))]);
          }
        }
      } else if (init && typeof init === "object") {
        var keys = Object.keys(init);
        for (var j = 0; j < keys.length; j++) {
          this.append(keys[j], String(init[keys[j]]));
        }
      }
    }
    append(k, v) { this._entries.push([String(k), String(v)]); }
    get(k) {
      for (var i = 0; i < this._entries.length; i++) if (this._entries[i][0] === k) return this._entries[i][1];
      return null;
    }
    getAll(k) {
      var out = [];
      for (var i = 0; i < this._entries.length; i++) if (this._entries[i][0] === k) out.push(this._entries[i][1]);
      return out;
    }
    has(k) { return this.get(k) !== null; }
    set(k, v) { this.delete(k); this.append(k, v); }
    delete(k) { this._entries = this._entries.filter(function(e) { return e[0] !== k; }); }
    toString() {
      return this._entries.map(function(e) { return encodeURIComponent(e[0]) + "=" + encodeURIComponent(e[1]); }).join("&");
    }
  }
  globalThis.URLSearchParams = URLSearchParams;

  class URL {
    constructor(url, base) {
      var res = JSON.parse(__native_parse_url(String(url), base ? String(base) : ""));
      if (res.error) throw new TypeError(res.error);
      this.href = res.href;
      this.origin = res.origin;
      this.protocol = res.protocol;
      this.host = res.host;
      this.hostname = res.hostname;
      this.port = res.port;
      this.pathname = res.pathname;
      this.search = res.search;
      this.hash = res.hash;
      this.searchParams = new URLSearchParams(res.search);
    }
    toString() { return this.href; }
    toJSON() { return this.href; }
  }
  globalThis.URL = URL;

  class SafeBuffer extends Uint8Array {
    static from(arg, enc) {
      if (typeof arg === "string") {
        var e = (enc || "utf8").toLowerCase();
        if (e === "base64") {
          var bin = globalThis.atob(arg);
          var arr = new SafeBuffer(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          return arr;
        }
        if (e === "hex") {
          var len = Math.floor(arg.length / 2);
          var out = new SafeBuffer(len);
          for (var j = 0; j < len; j++) out[j] = parseInt(arg.substr(j * 2, 2), 16);
          return out;
        }
        var utf8 = unescape(encodeURIComponent(arg));
        var buf = new SafeBuffer(utf8.length);
        for (var k = 0; k < utf8.length; k++) buf[k] = utf8.charCodeAt(k);
        return buf;
      }
      return new SafeBuffer(arg || 0);
    }
    toString(enc) {
      var e = (enc || "utf8").toLowerCase();
      var bin = "";
      for (var i = 0; i < this.length; i++) bin += String.fromCharCode(this[i]);
      if (e === "base64") return globalThis.btoa(bin);
      if (e === "hex") {
        var hex = "";
        for (var j = 0; j < this.length; j++) hex += (this[j] < 16 ? "0" : "") + this[j].toString(16);
        return hex;
      }
      if (e === "binary" || e === "latin1") return bin;
      try { return decodeURIComponent(escape(bin)); } catch (_) { return bin; }
    }
  }
  globalThis.Buffer = SafeBuffer;

  globalThis.__fetch_seq = 0;
  globalThis.__pending_fetches = Object.create(null);
  globalThis.__resolve_fetch = function(id, raw) {
    var entry = globalThis.__pending_fetches[id];
    if (!entry) return;
    delete globalThis.__pending_fetches[id];
    var res;
    try {
      res = JSON.parse(raw);
    } catch (e) {
      entry.reject(new Error("Invalid fetch response payload: " + String(e)));
      return;
    }
    if (res.error) {
      entry.reject(new Error(res.error));
      return;
    }
    entry.resolve({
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

  globalThis.fetch = function(url, init) {
    init = init || {};
    var method = String(init.method || "GET").toUpperCase();
    var body = init.body != null ? String(init.body) : "";
    var headersJson = init.headers ? JSON.stringify(init.headers) : "{}";
    return new Promise(function(resolve, reject) {
      var id = ++globalThis.__fetch_seq;
      globalThis.__pending_fetches[id] = { resolve: resolve, reject: reject };
      __native_fetch_start(id, String(url), method, body, headersJson);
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
    let allowed_for_redirects = Arc::new(options.allowed_hosts.clone());
    let redirect_hosts = allowed_for_redirects.clone();
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::custom(move |attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.error("Too many redirects");
            }
            if validate_public_url(attempt.url().as_str()).is_err() {
                return attempt.error("Redirect target blocked by SSRF guard");
            }
            if let Some(host) = attempt.url().host_str() {
                if !is_host_allowed(host, &redirect_hosts) {
                    return attempt.error("Redirect host not allowed");
                }
            }
            attempt.follow()
        }))
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| CoreError::InvalidInput(format!("Failed creating sandbox HTTP client: {e}")))?;

    tokio::task::spawn_blocking(move || {
        let runtime = Runtime::new()
            .map_err(|e| CoreError::InvalidInput(format!("Failed creating QuickJS runtime: {e}")))?;
        runtime.set_memory_limit(options.memory_limit_bytes);
        runtime.set_max_stack_size(DEFAULT_STACK_LIMIT_BYTES);

        let deadline = Instant::now() + options.timeout;
        let cancel_flag = options.cancel_flag.clone();
    let cf_challenges = options.cf_challenges.clone();
    let cf_html_fallback = options.cf_html_fallback.clone();
    let cf_html_direct = options.cf_html_direct.clone();
    let cf_post_fallback = options.cf_post_fallback.clone();
        let cancel_for_interrupt = cancel_flag.clone();
        runtime.set_interrupt_handler(Some(Box::new(move || {
            Instant::now() >= deadline
                || cancel_for_interrupt
                    .as_ref()
                    .is_some_and(|f| f.load(Ordering::Relaxed))
        })));

        let context = Context::full(&runtime)
            .map_err(|e| CoreError::InvalidInput(format!("Failed creating QuickJS context: {e}")))?;

        let allowed_hosts = allowed_for_redirects;
        let cookies_map = Arc::new(options.cookies.clone());
        let ua_override = Arc::new(options.user_agent.clone());
        let params_json = serde_json::to_string(&params)?;

        let (fetch_tx, fetch_rx) = mpsc::channel::<(u64, String)>();
        let in_flight = Arc::new(AtomicUsize::new(0));

        context.with(|ctx| -> CoreResult<()> {
            let globals = ctx.globals();

            globals
                .set(
                    "__native_console",
                    Function::new(ctx.clone(), |level: String, message: String| {
                        let is_err_or_warn = level == "error" || level == "warn";
                        if is_err_or_warn || cfg!(debug_assertions) {
                            eprintln!("[ext:{level}] {message}");
                        }
                    })
                    .map_err(|e| CoreError::InvalidInput(e.to_string()))?,
                )
                .map_err(|e| CoreError::InvalidInput(e.to_string()))?;

            globals
                .set(
                    "__native_select",
                    Function::new(ctx.clone(), native_select)
                        .map_err(|e| CoreError::InvalidInput(e.to_string()))?,
                )
                .map_err(|e| CoreError::InvalidInput(e.to_string()))?;

            globals
                .set(
                    "__native_parse_url",
                    Function::new(ctx.clone(), native_parse_url)
                        .map_err(|e| CoreError::InvalidInput(e.to_string()))?,
                )
                .map_err(|e| CoreError::InvalidInput(e.to_string()))?;

            let allowed_clone = allowed_hosts.clone();
            let client_clone = client.clone();
            let handle_clone = handle.clone();
            let cookies_clone = cookies_map.clone();
            let ua_clone = ua_override.clone();
            let tx_clone = fetch_tx.clone();
            let in_flight_clone = in_flight.clone();
            globals
                .set(
                    "__native_fetch_start",
                    Function::new(
                        ctx.clone(),
                        move |id: u64, url: String, method: String, body: String, headers_json: String| {
                            in_flight_clone.fetch_add(1, Ordering::SeqCst);

                            let parsed = match validate_public_url(&url) {
                                Ok(u) => u,
                                Err(e) => {
                                    let _ = tx_clone.send((id, json!({ "error": e.to_string() }).to_string()));
                                    return;
                                }
                            };

                            if let Some(host) = parsed.host_str() {
                                if !is_host_allowed(host, &allowed_clone) {
                                    let _ = tx_clone.send((
                                        id,
                                        json!({
                                            "error": format!("Security Exception: host \"{host}\" not allowed")
                                        })
                                        .to_string(),
                                    ));
                                    return;
                                }
                            }

                            let req_method = reqwest::Method::from_bytes(method.as_bytes())
                                .unwrap_or(reqwest::Method::GET);
                            let mut hmap = HeaderMap::new();
                            let mut raw_headers_for_fallback = HashMap::new();
                            let mut has_ua = false;
                            let mut has_cookie = false;
                            if let Ok(parsed_headers) =
                                serde_json::from_str::<HashMap<String, String>>(&headers_json)
                            {
                                for (k, v) in parsed_headers {
                                    if k.eq_ignore_ascii_case("user-agent") {
                                        has_ua = true;
                                    }
                                    if k.eq_ignore_ascii_case("cookie") {
                                        has_cookie = true;
                                    }
                                    raw_headers_for_fallback.insert(k.clone(), v.clone());
                                    if let (Ok(name), Ok(val)) = (
                                        HeaderName::from_bytes(k.as_bytes()),
                                        HeaderValue::from_str(&v),
                                    ) {
                                        hmap.insert(name, val);
                                    }
                                }
                            }
                            if !has_cookie {
                                if let Some(host) = parsed.host_str() {
                                    if let Some(cookie_val) =
                                        lookup_cookie_for_host(&cookies_clone, host)
                                    {
                                        if let Ok(val) = HeaderValue::from_str(cookie_val) {
                                            hmap.insert(reqwest::header::COOKIE, val);
                                        }
                                    }
                                }
                            }
                            if !has_ua {
                                let ua_str = ua_clone.as_deref().unwrap_or(DEFAULT_SANDBOX_UA);
                                if let Ok(ua) = HeaderValue::from_str(ua_str) {
                                    hmap.insert(reqwest::header::USER_AGENT, ua);
                                }
                            }

                            let client_task = client_clone.clone();
                            let tx_task = tx_clone.clone();
                            let cf_challenges_task = cf_challenges.clone();
                            let cf_fallback_task = cf_html_fallback.clone();
                            let cf_direct_task = cf_html_direct.clone();
                            let cf_post_fallback_task = cf_post_fallback.clone();
                            let is_get = req_method == reqwest::Method::GET;
                            let is_post = req_method == reqwest::Method::POST;
                            let body_for_fallback = if is_post { body.clone() } else { String::new() };
                            handle_clone.spawn(async move {
                                // Smart fast-path: skip wasted reqwest 403 on hosts already known
                                // to require WebView2 (never invoked for non-CF hosts).
                                if is_get {
                                    if let Some(ref direct_fn) = cf_direct_task {
                                        if let Some(webview_html) =
                                            direct_fn(parsed.to_string()).await
                                        {
                                            #[cfg(debug_assertions)]
                                            eprintln!(
                                                "[sandbox-fetch] WebView2 direct OK ({} bytes) {}",
                                                webview_html.len(),
                                                parsed
                                            );
                                            let _ = tx_task.send((
                                                id,
                                                json!({
                                                    "status": 200,
                                                    "url": parsed.to_string(),
                                                    "headers": { "content-type": "text/html; charset=utf-8" },
                                                    "body": webview_html
                                                })
                                                .to_string(),
                                            ));
                                            return;
                                        }
                                    }
                                }

                                let mut req = client_task
                                    .request(req_method, parsed.clone())
                                    .headers(hmap);
                                if !body.is_empty() {
                                    req = req.body(body);
                                }

                                let payload = match req.send().await {
                                    Ok(resp) => {
                                        let status = resp.status().as_u16();
                                        let final_url = resp.url().to_string();
                                        #[cfg(debug_assertions)]
                                        eprintln!("[sandbox-fetch] {status} {final_url}");
                                        let mut resp_headers = HashMap::new();
                                        for (k, v) in resp.headers() {
                                            if let Ok(s) = v.to_str() {
                                                resp_headers.insert(
                                                    k.as_str().to_lowercase(),
                                                    s.to_string(),
                                                );
                                            }
                                        }
                                        let text = resp.text().await.unwrap_or_default();
                                        if is_cloudflare_challenge(status, &resp_headers, &text) {
                                            // Mihon-style fallback: ONLY for GET requests that hit a real CF challenge
                                            if is_get {
                                                if let Some(ref fallback) = cf_fallback_task {
                                                    if let Some(webview_html) =
                                                        fallback(final_url.clone()).await
                                                    {
                                                        #[cfg(debug_assertions)]
                                                        eprintln!(
                                                            "[sandbox-fetch] WebView2 fallback OK ({} bytes) {final_url}",
                                                            webview_html.len()
                                                        );
                                                        let _ = tx_task.send((
                                                            id,
                                                            json!({
                                                                "status": 200,
                                                                "url": final_url,
                                                                "headers": { "content-type": "text/html; charset=utf-8" },
                                                                "body": webview_html
                                                            })
                                                            .to_string(),
                                                        ));
                                                        return;
                                                    }
                                                }
                                            } else if is_post {
                                                if let Some(ref post_fallback) = cf_post_fallback_task {
                                                    if let Some(webview_resp) = post_fallback(
                                                        final_url.clone(),
                                                        body_for_fallback,
                                                        raw_headers_for_fallback,
                                                    )
                                                    .await
                                                    {
                                                        #[cfg(debug_assertions)]
                                                        eprintln!(
                                                            "[sandbox-fetch] WebView2 POST fallback {} ({} bytes) {final_url}",
                                                            webview_resp.status,
                                                            webview_resp.body.len()
                                                        );
                                                        let mut fb_headers = HashMap::new();
                                                        if let Some(ct) = webview_resp.content_type {
                                                            fb_headers.insert("content-type".to_string(), ct);
                                                        }
                                                        let _ = tx_task.send((
                                                            id,
                                                            json!({
                                                                "status": webview_resp.status,
                                                                "url": final_url,
                                                                "headers": fb_headers,
                                                                "body": webview_resp.body
                                                            })
                                                            .to_string(),
                                                        ));
                                                        return;
                                                    }
                                                }
                                            }
                                            if let Some(ref collector) = cf_challenges_task {
                                                if let Ok(mut guard) = collector.lock() {
                                                    if !guard.iter().any(|u| u == &final_url) {
                                                        guard.push(final_url.clone());
                                                    }
                                                }
                                            }
                                        }
                                        json!({
                                            "status": status,
                                            "url": final_url,
                                            "headers": resp_headers,
                                            "body": text
                                        })
                                        .to_string()
                                    }
                                    Err(e) => {
                                        #[cfg(debug_assertions)]
                                        eprintln!("[sandbox-fetch] ERR {url}: {e}");
                                        json!({ "error": e.to_string() }).to_string()
                                    }
                                };

                                let _ = tx_task.send((id, payload));
                            });
                        },
                    )
                    .map_err(|e| CoreError::InvalidInput(e.to_string()))?,
                )
                .map_err(|e| CoreError::InvalidInput(e.to_string()))?;

            ctx.eval::<(), _>(CHEERIO_SHIM_JS)
                .map_err(|e| CoreError::InvalidInput(format!("Failed initializing shim: {e}")))?;

            let wrapped = format!(
                r#"(function() {{
                    globalThis.__ext_done = false;
                    globalThis.__ext_out = "null";
                    globalThis.__ext_err = null;
                    var params = {params_json};
                    try {{
                        var __result = (function() {{
                            {code}
                        }})();
                        Promise.resolve(__result).then(
                            function(val) {{
                                globalThis.__ext_out = JSON.stringify(val === undefined ? null : val);
                                globalThis.__ext_done = true;
                            }},
                            function(err) {{
                                globalThis.__ext_err = err && err.message ? String(err.message) : String(err);
                                globalThis.__ext_done = true;
                            }}
                        );
                    }} catch (e) {{
                        globalThis.__ext_err = e && e.message ? String(e.message) : String(e);
                        globalThis.__ext_done = true;
                    }}
                }})()"#
            );

            ctx.eval::<(), _>(wrapped)
                .map_err(|e| CoreError::InvalidInput(format!("Extension execution error: {e}")))?;
            Ok(())
        })?;

        // Cooperative event loop: drain QuickJS microtasks and resolve concurrent async fetches
        loop {
            if cancel_flag
                .as_ref()
                .is_some_and(|f| f.load(Ordering::Relaxed))
            {
                return Err(CoreError::InvalidInput(
                    "Extension execution cancelled".to_string(),
                ));
            }
            while runtime.is_job_pending() {
                if cancel_flag
                    .as_ref()
                    .is_some_and(|f| f.load(Ordering::Relaxed))
                {
                    return Err(CoreError::InvalidInput(
                        "Extension execution cancelled".to_string(),
                    ));
                }
                if Instant::now() >= deadline {
                    return Err(CoreError::InvalidInput(
                        "Extension execution timed out".to_string(),
                    ));
                }
                match runtime.execute_pending_job() {
                    Ok(true) => continue,
                    Ok(false) => break,
                    Err(_) => {
                        return Err(CoreError::InvalidInput(
                            "Extension promise execution error".to_string(),
                        ));
                    }
                }
            }

            let is_done = context.with(|ctx| {
                ctx.globals()
                    .get::<_, bool>("__ext_done")
                    .unwrap_or(false)
            });
            if is_done {
                break;
            }

            // Drain any completed fetches immediately without blocking
            let mut resolved_any = false;
            while let Ok((id, payload)) = fetch_rx.try_recv() {
                in_flight.fetch_sub(1, Ordering::SeqCst);
                resolved_any = true;
                context.with(|ctx| -> CoreResult<()> {
                    let resolve_fn: Function = ctx
                        .globals()
                        .get("__resolve_fetch")
                        .map_err(|e| CoreError::InvalidInput(e.to_string()))?;
                    resolve_fn
                        .call::<_, ()>((id, payload))
                        .map_err(|e| CoreError::InvalidInput(e.to_string()))?;
                    Ok(())
                })?;
            }
            if resolved_any {
                continue;
            }

            if in_flight.load(Ordering::SeqCst) == 0 {
                break;
            }

            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(CoreError::InvalidInput(
                    "Extension execution timed out".to_string(),
                ));
            }
            match fetch_rx.recv_timeout(remaining.min(Duration::from_millis(50))) {
                Ok((id, payload)) => {
                    in_flight.fetch_sub(1, Ordering::SeqCst);
                    context.with(|ctx| -> CoreResult<()> {
                        let resolve_fn: Function = ctx
                            .globals()
                            .get("__resolve_fetch")
                            .map_err(|e| CoreError::InvalidInput(e.to_string()))?;
                        resolve_fn
                            .call::<_, ()>((id, payload))
                            .map_err(|e| CoreError::InvalidInput(e.to_string()))?;
                        Ok(())
                    })?;
                }
                Err(mpsc::RecvTimeoutError::Timeout) => continue,
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }

        let result_json: String = context.with(|ctx| -> CoreResult<String> {
            let globals = ctx.globals();
            if let Ok(Some(err_msg)) = globals.get::<_, Option<String>>("__ext_err") {
                return Err(CoreError::InvalidInput(format!(
                    "Extension execution error: {err_msg}"
                )));
            }
            let out = globals
                .get::<_, String>("__ext_out")
                .unwrap_or_else(|_| "null".to_string());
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

    #[test]
    fn detects_cloudflare_challenge_responses() {
        let mut headers = HashMap::new();
        assert!(!is_cloudflare_challenge(200, &headers, "Just a moment..."));
        assert!(!is_cloudflare_challenge(404, &headers, "Just a moment..."));
        assert!(is_cloudflare_challenge(403, &headers, "<title>Just a moment...</title>"));
        assert!(is_cloudflare_challenge(503, &headers, "challenges.cloudflare.com"));
        assert!(!is_cloudflare_challenge(403, &headers, "Forbidden"));

        headers.insert("cf-mitigated".into(), "challenge".into());
        assert!(is_cloudflare_challenge(403, &headers, "empty"));
    }

    #[tokio::test]
    async fn resolves_async_promises_and_web_globals() {
        let code = r#"
            async function run() {
                const u = new URL('/watch?id=42', 'https://example.com');
                const encoded = btoa('hello');
                const decoded = atob(encoded);
                const bufHex = Buffer.from('ab', 'utf8').toString('hex');
                const $ = cheerio.load('<button><span>1</span> Server One</button>');
                const txt = $('button').contents().filter((i, n) => n.nodeType === 3).text().trim();
                return {
                    href: u.href,
                    id: u.searchParams.get('id'),
                    decoded,
                    bufHex,
                    txt,
                    feed: params.activeFeed
                };
            }
            return run();
        "#;
        let out = execute_extension_js(
            code.into(),
            json!({ "activeFeed": "popular" }),
            RuntimeOptions::default(),
        )
        .await
        .unwrap();
        assert_eq!(out["href"], "https://example.com/watch?id=42");
        assert_eq!(out["id"], "42");
        assert_eq!(out["decoded"], "hello");
        assert_eq!(out["bufHex"], "6162");
        assert_eq!(out["txt"], "Server One");
        assert_eq!(out["feed"], "popular");
    }

    #[tokio::test]
    async fn supports_closest_is_and_parent_in_cheerio_shim() {
        let code = r#"
            const $ = cheerio.load(`
                <header class="RigtHeader"><a href="/nav">Nav</a></header>
                <main><article class="card"><a href="/anime/1"><div class="title"><h4>Monster</h4></div></a></article></main>
            `);
            const links = [];
            $('a').each((i, el) => {
                const $a = $(el);
                if ($a.closest('.RigtHeader, header, nav, .header').length > 0) return;
                const h = $a.find('.title h4, h4, .title').first();
                const title = h.is('h4') ? h.text().trim() : h.find('h4').text().trim();
                links.push({ href: $a.attr('href'), title, inCard: $a.parent('.card').length === 1 });
            });
            return links;
        "#;
        let out = execute_extension_js(code.into(), json!({}), RuntimeOptions::default())
            .await
            .unwrap();
        assert_eq!(out.as_array().unwrap().len(), 1);
        assert_eq!(out[0]["href"], "/anime/1");
        assert_eq!(out[0]["title"], "Monster");
        assert_eq!(out[0]["inCard"], true);
    }

    #[tokio::test]
    async fn handles_async_fetch_settlement_and_console_forwarding() {
        let code = r#"
            async function run() {
                const circular = { name: 'test' };
                circular.self = circular;
                console.log('hello', { a: 1 }, circular);
                console.info('info');
                console.warn('warn');
                console.error('err');

                const results = await Promise.allSettled([
                    fetch('http://127.0.0.1:1/a'),
                    fetch('http://127.0.0.1:2/b')
                ]);
                return {
                    count: results.length,
                    statuses: results.map(r => r.status),
                    bothBlocked: results.every(r => r.status === 'rejected' && String(r.reason).length > 0)
                };
            }
            return run();
        "#;
        let out = execute_extension_js(code.into(), json!({}), RuntimeOptions::default())
            .await
            .unwrap();
        assert_eq!(out["count"], 2);
        assert_eq!(out["statuses"][0], "rejected");
        assert_eq!(out["statuses"][1], "rejected");
        assert_eq!(out["bothBlocked"], true);
    }
}
