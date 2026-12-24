use super::*;

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let path = std::env::temp_dir().join(format!("arrakis-delete-test-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
    fn project(&self, id: &str) -> PathBuf {
        let folder = self.0.join(id);
        fs::create_dir_all(folder.join("sections")).unwrap();
        fs::create_dir_all(folder.join("assets")).unwrap();
        fs::write(folder.join("project.json"), json!({"id": id}).to_string()).unwrap();
        fs::write(folder.join("sections/chapter.json"), "chapter").unwrap();
        fs::write(folder.join("assets/picture.png"), "picture").unwrap();
        folder
    }
}
impl Drop for Fixture { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

#[test]
fn deletes_only_the_selected_project_and_supports_retry() {
    let root = Fixture::new();
    let deleted = root.project("delete-me");
    let kept = root.project("keep-me");
    fs::write(root.0.join("export.pdf"), "export").unwrap();
    delete_writing_project_at(&root.0, "delete-me").unwrap();
    assert!(!deleted.exists());
    assert!(kept.join("sections/chapter.json").exists());
    assert!(kept.join("assets/picture.png").exists());
    assert!(root.0.join("export.pdf").exists());
    delete_writing_project_at(&root.0, "delete-me").unwrap();
}

#[test]
fn rejects_traversal_unrelated_folders_and_mismatched_projects() {
    let root = Fixture::new();
    let kept = root.project("keep-me");
    for id in ["", ".", "..", "../keep-me", "keep-me/sections", "keep-me\\sections", "/"] {
        assert!(delete_writing_project_at(&root.0, id).is_err());
    }
    fs::create_dir(root.0.join("unrelated")).unwrap();
    fs::write(root.0.join("unrelated/important.txt"), "keep").unwrap();
    assert!(delete_writing_project_at(&root.0, "unrelated").is_err());
    fs::write(kept.join("project.json"), json!({"id": "different"}).to_string()).unwrap();
    assert!(delete_writing_project_at(&root.0, "keep-me").is_err());
    assert!(kept.join("assets/picture.png").exists());
    assert!(root.0.join("unrelated/important.txt").exists());
}

#[cfg(unix)]
#[test]
fn rejects_linked_project_and_does_not_follow_nested_links() {
    use std::os::unix::fs::symlink;
    let root = Fixture::new();
    let outside = Fixture::new();
    let original = outside.project("linked");
    symlink(&original, root.0.join("linked")).unwrap();
    assert!(delete_writing_project_at(&root.0, "linked").is_err());
    let owned = root.project("owned");
    symlink(&original, owned.join("assets/linked-folder")).unwrap();
    delete_writing_project_at(&root.0, "owned").unwrap();
    assert!(original.join("assets/picture.png").exists());
}
