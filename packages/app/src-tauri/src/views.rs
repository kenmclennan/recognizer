use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

use serde_json::{json, Value};

use crate::core_client::CoreClient;

const VIEWS: &str = ".recognizer/views";

pub type Snapshot = Vec<(String, u128, u64)>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ViewLookup {
    pub valid: bool,
    pub exists: bool,
}

pub trait ViewChecks {
    fn look_up(&self, folder: &Path, name: &str) -> Result<ViewLookup, String>;
}

pub struct CoreViews {
    core: CoreClient,
}

impl CoreViews {
    pub fn new(core: CoreClient) -> Self {
        CoreViews { core }
    }
}

impl ViewChecks for CoreViews {
    fn look_up(&self, folder: &Path, name: &str) -> Result<ViewLookup, String> {
        let reply = self.core.call(
            "views",
            Some(folder),
            "view.lookup",
            json!({ "name": name }),
        )?;
        let flag = |pointer: &str| reply.pointer(pointer).and_then(Value::as_bool);

        match (flag("/ok/valid"), flag("/ok/exists")) {
            (Some(valid), Some(exists)) => Ok(ViewLookup { valid, exists }),
            _ => Err(["/unavailable/hint", "/unavailable/reason", "/error"]
                .iter()
                .find_map(|pointer| reply.pointer(pointer).and_then(Value::as_str))
                .unwrap_or("the service could not look up the view")
                .to_string()),
        }
    }
}

pub fn view_link(folder: &Path, name: &str, checks: &dyn ViewChecks) -> Result<String, String> {
    if !checks.look_up(folder, name)?.valid {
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
    use crate::core_client::{Launcher, Sink};
    use std::cell::RefCell;
    use std::process::Command;
    use std::sync::Arc;
    use tempfile::TempDir;

    fn repo() -> TempDir {
        let dir = TempDir::new().unwrap();

        fs::create_dir_all(dir.path().join(VIEWS)).unwrap();

        dir
    }

    struct Recording {
        asked: RefCell<Vec<String>>,
    }

    impl ViewChecks for Recording {
        fn look_up(&self, _folder: &Path, name: &str) -> Result<ViewLookup, String> {
            self.asked.borrow_mut().push(name.to_string());

            Ok(ViewLookup {
                valid: name != "../x",
                exists: false,
            })
        }
    }

    #[test]
    fn view_link_names_the_folder_and_validates_the_view() {
        let dir = repo();
        let checks = Recording {
            asked: RefCell::new(Vec::new()),
        };
        let link = view_link(dir.path(), "overview", &checks).unwrap();

        assert!(link.starts_with("recognizer://open?repo=%2F"));
        assert!(link.ends_with("&view=overview"));

        let refused = view_link(dir.path(), "../x", &checks).unwrap_err();

        assert!(refused.contains("is not a valid view name"), "{refused}");
        assert_eq!(*checks.asked.borrow(), ["overview", "../x"]);
    }

    struct Silent;

    impl Sink for Silent {
        fn emit(&self, _label: &str, _item: &Value) {}
    }

    fn core_answering(reply: &str) -> CoreClient {
        let body = format!(
            r#"while read -r line; do
  id=${{line#*\"id\":}}
  id=${{id%%,*}}
  echo "{{\"id\":$id,{reply}}}"
done"#
        );
        let launcher: Launcher = Box::new(move || {
            let mut command = Command::new("/bin/sh");

            command.arg("-c").arg(&body);

            Ok(command)
        });

        CoreClient::new(launcher, Arc::new(Silent))
    }

    #[test]
    fn core_views_reads_the_service_reply() {
        let views = CoreViews::new(core_answering(
            r#"\"ok\":{\"valid\":true,\"exists\":false}"#,
        ));

        assert_eq!(
            views.look_up(Path::new("/r"), "a"),
            Ok(ViewLookup {
                valid: true,
                exists: false
            })
        );
    }

    #[test]
    fn core_views_returns_the_service_error() {
        let views = CoreViews::new(core_answering(r#"\"error\":\"boom\""#));
        let error = views.look_up(Path::new("/r"), "a").unwrap_err();

        assert!(error.contains("boom"), "{error}");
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
