import { Folder } from "@recognizer/core";
import { compactFolders } from "../src/folder-compaction";
import { buildTree, type FolderNode } from "../src/tree-model";

export function treeOf(ids: readonly string[]): FolderNode {
  return buildTree(ids, compactFolders(Folder.derive(ids)));
}
