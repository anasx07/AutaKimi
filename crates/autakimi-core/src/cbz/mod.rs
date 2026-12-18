use std::fs::File;
use std::io::Read;
use std::path::Path;

use zip::ZipArchive;

use crate::error::{CoreError, CoreResult};

/// Maximum allowed decompressed size of a single CBZ page (25 MB).
pub const MAX_CBZ_ENTRY_BYTES: u64 = 25 * 1024 * 1024;
/// Maximum allowed total decompressed bytes across a single archive read.
const IMAGE_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp", "gif", "avif", "bmp"];

fn is_image_entry(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    if lower.starts_with("__macosx/") || lower.contains("..") {
        return false;
    }
    Path::new(&lower)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| IMAGE_EXTENSIONS.contains(&ext))
}

/// Lists sorted image entry names inside a `.cbz`/`.zip` archive.
pub fn list_cbz_pages(archive_path: &Path) -> CoreResult<Vec<String>> {
    let file = File::open(archive_path)?;
    let mut archive = ZipArchive::new(file)
        .map_err(|e| CoreError::InvalidInput(format!("Invalid CBZ archive: {e}")))?;

    let mut pages = Vec::new();
    for i in 0..archive.len() {
        let entry = archive
            .by_index(i)
            .map_err(|e| CoreError::InvalidInput(format!("Corrupt CBZ entry: {e}")))?;
        if entry.is_file() && is_image_entry(entry.name()) {
            pages.push(entry.name().to_string());
        }
    }

    pages.sort_by_key(|a| a.to_lowercase());
    Ok(pages)
}

/// Reads a single image entry from a `.cbz`/`.zip` archive with strict
/// decompression size limits (zip-bomb protection).
pub fn read_cbz_page(archive_path: &Path, entry_name: &str) -> CoreResult<Vec<u8>> {
    if !is_image_entry(entry_name) {
        return Err(CoreError::InvalidInput(format!(
            "Disallowed CBZ entry: {entry_name}"
        )));
    }

    let file = File::open(archive_path)?;
    let mut archive = ZipArchive::new(file)
        .map_err(|e| CoreError::InvalidInput(format!("Invalid CBZ archive: {e}")))?;

    let entry = archive
        .by_name(entry_name)
        .map_err(|_| CoreError::NotFound(format!("CBZ page not found: {entry_name}")))?;

    if entry.size() > MAX_CBZ_ENTRY_BYTES {
        return Err(CoreError::InvalidInput(format!(
            "CBZ entry exceeds max size limit ({} bytes)",
            MAX_CBZ_ENTRY_BYTES
        )));
    }

    let mut limited = entry.take(MAX_CBZ_ENTRY_BYTES + 1);
    let mut buf = Vec::new();
    limited.read_to_end(&mut buf)?;

    if (buf.len() as u64) > MAX_CBZ_ENTRY_BYTES {
        return Err(CoreError::InvalidInput(
            "CBZ entry exceeded safe decompression limit".to_string(),
        ));
    }

    Ok(buf)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    #[test]
    fn lists_and_reads_cbz_pages_safely() {
        let dir = tempfile::tempdir().unwrap();
        let cbz_path = dir.path().join("chapter1.cbz");

        {
            let file = File::create(&cbz_path).unwrap();
            let mut zip = ZipWriter::new(file);
            let opts = SimpleFileOptions::default();
            zip.start_file("002.png", opts).unwrap();
            zip.write_all(b"PNG2").unwrap();
            zip.start_file("001.jpg", opts).unwrap();
            zip.write_all(b"JPG1").unwrap();
            zip.start_file("notes.txt", opts).unwrap();
            zip.write_all(b"ignore").unwrap();
            zip.finish().unwrap();
        }

        let pages = list_cbz_pages(&cbz_path).unwrap();
        assert_eq!(pages, vec!["001.jpg", "002.png"]);

        let data = read_cbz_page(&cbz_path, "001.jpg").unwrap();
        assert_eq!(data, b"JPG1");

        assert!(read_cbz_page(&cbz_path, "../evil.jpg").is_err());
        assert!(read_cbz_page(&cbz_path, "notes.txt").is_err());
    }
}
