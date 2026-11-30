use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const VIEWS: &str = ".recognizer/views";

pub type Snapshot = Vec<(String, u128, u64)>;

pub fn valid_name(name: &str) -> bool {
    let mut characters = name.chars();

    name.len() <= 64
        && characters
            .next()
            .is_some_and(|first| first.is_ascii_alphanumeric())
        && characters.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

pub fn view_file(folder: &Path, name: &str) -> PathBuf {
    folder.join(VIEWS).join(format!("{name}.json"))
}

pub fn view_link(folder: &Path, name: &str) -> Result<String, String> {
    if !valid_name(name) {
        return Err(format!("{name:?} is not a valid view name"));
    }

    Ok(crate::link::build(folder, name))
}

pub fn snapshot(folder: &Path) -> Snapshot {
    let mut files: Snapshot = fs::read_dir(folder.join(VIEWS))
        .map(|entries| {
            entries
                .filter_map(|entry| {
                    let entry = entry.ok()?;
                    let name = entry.file_name().into_string().ok()?;
                    let metadata = entry.metadata().ok()?;
                    let modified = metadata
                        .modified()
                        .ok()?
                        .duration_since(UNIX_EPOCH)
                        .ok()?
                        .as_nanos();

                    Some((name, modified, metadata.len()))
                })
                .collect()
        })
        .unwrap_or_default();

    files.sort();

    files
}

pub fn snapshot_changed(previous: &Snapshot, next: &Snapshot) -> bool {
    previous != next
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn every_case_in_the_shared_view_name_table_agrees_with_valid_name() {
        let text = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../../fixtures/view-names/syntax.json"
        ))
        .unwrap();
        let cases: Vec<serde_json::Value> = serde_json::from_str(&text).unwrap();

        assert!(cases.len() > 18);

        for case in cases {
            let name = case["name"].as_str().unwrap();

            assert_eq!(valid_name(name), case["ok"].as_bool().unwrap(), "{name:?}");
        }
    }

    fn repo() -> TempDir {
        let dir = TempDir::new().unwrap();

        fs::create_dir_all(dir.path().join(VIEWS)).unwrap();

        dir
    }

    #[test]
    fn names_that_could_leave_the_views_folder_are_rejected() {
        assert!(valid_name("overview"));
        assert!(valid_name("a_b-1"));
        assert!(valid_name(&"a".repeat(64)));
        assert!(!valid_name("../x"));
        assert!(!valid_name("a/b"));
        assert!(!valid_name(""));
        assert!(!valid_name(&"a".repeat(65)));
        assert!(!valid_name("-leading"));
        assert!(!valid_name("dot.json"));
    }

    #[test]
    fn view_link_names_the_folder_and_validates_the_view() {
        let dir = repo();
        let link = view_link(dir.path(), "overview").unwrap();

        assert!(link.starts_with("recognizer://open?repo=%2F"));
        assert!(link.ends_with("&view=overview"));
        assert!(view_link(dir.path(), "../x").is_err());
    }

    #[test]
    fn a_snapshot_changes_when_a_file_is_written_or_removed() {
        let dir = repo();
        let views = dir.path().join(VIEWS);
        let empty = snapshot(dir.path());

        fs::write(views.join("a.json"), "1").unwrap();

        let one = snapshot(dir.path());

        assert!(snapshot_changed(&empty, &one));
        assert!(!snapshot_changed(&one, &snapshot(dir.path())));

        fs::write(views.join("a.json"), "12").unwrap();

        let longer = snapshot(dir.path());

        assert!(snapshot_changed(&one, &longer));

        fs::remove_file(views.join("a.json")).unwrap();

        assert!(snapshot_changed(&longer, &snapshot(dir.path())));
    }
}
