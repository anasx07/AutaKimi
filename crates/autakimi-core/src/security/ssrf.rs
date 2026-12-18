use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use url::Url;

use crate::error::{CoreError, CoreResult};

const BLOCKED_EXACT_HOSTS: &[&str] = &["localhost", "ip6-localhost", "ip6-loopback"];

const BLOCKED_SUFFIXES: &[&str] = &[
    ".local",
    ".internal",
    ".lan",
    ".localhost",
    ".nip.io",
    ".sslip.io",
    ".localtest.me",
];

/// Returns `true` if `hostname` resolves syntactically to a private, loopback,
/// link-local, CGNAT, benchmark, broadcast, or local-DNS host.
///
/// Properly strips IPv6 brackets (`[::1]`) and inspects IPv4-mapped IPv6
/// addresses (`::ffff:127.0.0.1`).
pub fn is_private_or_loopback_host(hostname: &str) -> bool {
    let lc = hostname
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_ascii_lowercase();

    if lc.is_empty() {
        return true;
    }

    if BLOCKED_EXACT_HOSTS.contains(&lc.as_str()) {
        return true;
    }

    if let Ok(ip) = lc.parse::<IpAddr>() {
        return is_private_ip(ip);
    }

    if BLOCKED_SUFFIXES.iter().any(|suffix| lc.ends_with(suffix)) {
        return true;
    }

    false
}

fn is_private_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_private_ipv4(v4),
        IpAddr::V6(v6) => is_private_ipv6(v6),
    }
}

fn is_private_ipv4(v4: Ipv4Addr) -> bool {
    let [a, b, _, _] = v4.octets();
    a == 0
        || a == 10
        || a == 127
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 168)
        || (a == 100 && (64..=127).contains(&b))
        || (a == 198 && (b == 18 || b == 19))
        || a == 255
}

fn is_private_ipv6(v6: Ipv6Addr) -> bool {
    if v6.is_unspecified() || v6.is_loopback() {
        return true;
    }
    if let Some(mapped) = v6.to_ipv4_mapped() {
        return is_private_ipv4(mapped);
    }
    let seg0 = v6.segments()[0];
    // Unique local (fc00::/7)
    if (seg0 & 0xfe00) == 0xfc00 {
        return true;
    }
    // Link-local (fe80::/10)
    if (seg0 & 0xffc0) == 0xfe80 {
        return true;
    }
    false
}

/// Validates that `raw_url` uses `http://` or `https://` and does not target a
/// private, loopback, or local-DNS host.
pub fn validate_public_url(raw_url: &str) -> CoreResult<Url> {
    let parsed =
        Url::parse(raw_url.trim()).map_err(|e| CoreError::InvalidUrl(format!("{raw_url}: {e}")))?;

    match parsed.scheme() {
        "http" | "https" => {}
        other => {
            return Err(CoreError::InvalidUrl(format!(
                "Disallowed URL scheme: {other}"
            )));
        }
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| CoreError::InvalidUrl(format!("Missing host in URL: {raw_url}")))?;

    if is_private_or_loopback_host(host) {
        return Err(CoreError::BlockedHost(host.to_string()));
    }

    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_loopback_and_private_ipv4() {
        assert!(is_private_or_loopback_host("127.0.0.1"));
        assert!(is_private_or_loopback_host("10.0.0.1"));
        assert!(is_private_or_loopback_host("172.16.5.10"));
        assert!(is_private_or_loopback_host("172.31.255.254"));
        assert!(is_private_or_loopback_host("192.168.1.1"));
        assert!(is_private_or_loopback_host("169.254.169.254"));
        assert!(is_private_or_loopback_host("100.64.0.1"));
        assert!(is_private_or_loopback_host("198.18.0.1"));
        assert!(is_private_or_loopback_host("0.0.0.0"));
        assert!(is_private_or_loopback_host("255.255.255.255"));
    }

    #[test]
    fn blocks_bracketed_ipv6_and_mapped_ipv4() {
        assert!(is_private_or_loopback_host("[::1]"));
        assert!(is_private_or_loopback_host("::1"));
        assert!(is_private_or_loopback_host("::"));
        assert!(is_private_or_loopback_host("[::ffff:127.0.0.1]"));
        assert!(is_private_or_loopback_host("::ffff:192.168.1.10"));
        assert!(is_private_or_loopback_host("[fe80::1]"));
        assert!(is_private_or_loopback_host("[fc00::1]"));
        assert!(is_private_or_loopback_host("fd12:3456:789a::1"));
    }

    #[test]
    fn blocks_local_and_rebinding_domains() {
        assert!(is_private_or_loopback_host("localhost"));
        assert!(is_private_or_loopback_host("foo.localhost"));
        assert!(is_private_or_loopback_host("service.local"));
        assert!(is_private_or_loopback_host("db.internal"));
        assert!(is_private_or_loopback_host("127.0.0.1.nip.io"));
        assert!(is_private_or_loopback_host("127.0.0.1.sslip.io"));
        assert!(is_private_or_loopback_host("app.localtest.me"));
        assert!(is_private_or_loopback_host(""));
    }

    #[test]
    fn allows_public_hosts_and_urls() {
        assert!(!is_private_or_loopback_host("example.com"));
        assert!(!is_private_or_loopback_host("1.1.1.1"));
        assert!(!is_private_or_loopback_host("8.8.8.8"));
        assert!(!is_private_or_loopback_host("172.32.0.1"));
        assert!(!is_private_or_loopback_host("2606:4700:4700::1111"));

        assert!(validate_public_url("https://example.com/path").is_ok());
        assert!(validate_public_url("http://[::1]:8080/").is_err());
        assert!(validate_public_url("file:///etc/passwd").is_err());
        assert!(validate_public_url("javascript:alert(1)").is_err());
    }
}
