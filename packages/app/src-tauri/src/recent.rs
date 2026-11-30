use std::path::PathBuf;

#[derive(Debug, PartialEq)]
pub enum OpenTarget {
    AssignTo(String),
    NewWindow,
}

pub fn open_target(focused: Option<&str>, focused_has_folder: bool) -> OpenTarget {
    match focused {
        Some(label) if !focused_has_folder => OpenTarget::AssignTo(label.to_string()),
        _ => OpenTarget::NewWindow,
    }
}

pub fn labels(list: &[PathBuf]) -> Vec<String> {
    let name = |folder: &PathBuf| {
        folder
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| folder.to_string_lossy().into_owned())
    };
    let parent = |folder: &PathBuf| {
        folder
            .parent()
            .and_then(|parent| parent.file_name())
            .map(|name| name.to_string_lossy().into_owned())
    };

    list.iter()
        .map(|folder| {
            let own = name(folder);
            let shared = list.iter().filter(|other| name(other) == own).count() > 1;

            match parent(folder) {
                Some(parent) if shared => format!("{own} ({parent})"),
                _ => own,
            }
        })
        .collect()
}
#[cfg(test)]
mod tests {
    use super::*;

    fn paths(names: &[&str]) -> Vec<PathBuf> {
        names.iter().map(PathBuf::from).collect()
    }

    #[test]
    fn distinct_folder_names_show_bare() {
        assert_eq!(
            labels(&paths(&["/work/shop/web", "/work/shop/api"])),
            vec!["web", "api"]
        );
    }

    #[test]
    fn colliding_folder_names_show_their_parent() {
        assert_eq!(
            labels(&paths(&[
                "/work/shop/api",
                "/work/billing/api",
                "/work/web"
            ])),
            vec!["api (shop)", "api (billing)", "web"]
        );
    }

    #[test]
    fn no_focused_window_opens_a_new_one() {
        assert_eq!(open_target(None, false), OpenTarget::NewWindow);
    }

    #[test]
    fn a_focused_window_without_a_folder_takes_the_choice() {
        assert_eq!(
            open_target(Some("w-1"), false),
            OpenTarget::AssignTo("w-1".to_string())
        );
    }

    #[test]
    fn a_focused_window_with_a_folder_opens_a_new_one() {
        assert_eq!(open_target(Some("w-1"), true), OpenTarget::NewWindow);
    }
}
