# Scanning

The scanning subdomain builds a model of a codebase's source and keeps it current. This is the target model; code that disagrees with it is being changed to match. Terms are defined in the [glossary](../glossary.md).

## What it does

A scan runs each language's scanner over the current code state and joins what they emit into one CodeGraph. A scan is cheap, so freshness is one comparison: when the fingerprint of the code state the last scan ran against differs from the current code state's fingerprint, the code is scanned again.

## The CodeGraph

The CodeGraph is a graph of the code: typed nodes, and several sets of edges over the same nodes. Views choose which nodes and which edge sets they show, so one graph serves many views.

### Nodes

- Layout nodes describe where the code is and how the language groups it:
  - `FolderNode`: a directory, identified by its path.
  - `FileNode`: a file, identified by its path. It carries the hash of its content, its file kind, whether it is an entry point, and its annotations.
  - `ModuleNode`: the language's logical unit of code, such as a Java package, a C# namespace, a Python package, or a Rust crate or `mod`. Identified by its language and qualified name, such as `java:com.shop.domain`. Each scanner declares what this unit is for its language.
- Content nodes are the leaves: the classes, interfaces, functions, methods, fields, types, constants and enums the code declares. Each kind is its own class with its own attributes (visibility, parameters, return type, tags, line span), never a bag of optional fields. A content node is identified by its `ModuleNode` and its qualified name, such as `com.shop.domain.Order.total`, the language's own name for it.
- `ExternalModuleNode`: a foreign library the code depends on.
- Test code is code: its files, logical units and content nodes are in the graph, marked as test code.

### Edge sets

- Containment: the physical layout (folder to folder, folder to file, file to content) and membership (a file, or part of one, belongs to a `ModuleNode`).
- Dependencies: depends, inherits, implements and declares. An edge is recorded at the finest level the scanner knows, such as a class using an interface. Dependencies between files, logical units and folders are rolled up through containment by the CodeGraph, never derived by a view. An edge that exists only at a coarser level, such as an import that names nothing or a Rust `mod` declaration, stays on the file or `ModuleNode`.
- Calls: calls, constructions, dispatch to implementations, and inferred calls, between content nodes.
- Tests: test code's uses of production code.
- An import the scanner could not resolve is an edge to an unresolved target that carries the import text, so it is never dropped.

### Invariants

The CodeGraph checks these when it is built and refuses a graph that breaks one:

- every identity is unique;
- every node except the root folder has exactly one layout parent;
- every edge ends at a node of the graph, an `ExternalModuleNode` or an unresolved target.

It is immutable. It answers queries by node and edge set, the rolled-up dependencies between layout nodes, and its difference from another CodeGraph: nodes added, removed and moved, and edges added and removed. Because identity follows the language's own names, a class moved between files of one logical unit is a move, not a removal and an addition.

## Scans and code state

- The code state is the whole structure of the source: the folder tree, the files in it and their contents. Its fingerprint covers exactly what the scanners select, so build output, ignored files and the `.recognizer` folder never change it.
- A `Scan` records when it ran, the fingerprint of the code state it ran against, and the CodeGraph it produced.
- The latest `Scan` and its CodeGraph are a disposable cache. A missing, unreadable or older-format cache is out of date and is rebuilt by scanning; it is never a refusal and never migrated.
- Past scans are not kept. Comparing two points in history builds the CodeGraph of each by scanning the code state at that revision.
- Sensor results are records, not cache. Each records the fingerprint and the file states it measured; what a sensor must measure again is the difference between that and the current CodeGraph.

## Ports

Each port is stated in the domain's terms. None is named after git or exposes git's concepts, and every adapter behind one can be replaced by another.

- Code state: the current code state's fingerprint, and what changed between two code states. A git-backed adapter and a folder-walking adapter both satisfy it.
- Scanners: a scanner, given a code state, answers its language's part of the CodeGraph, or a refusal with its reason.
- Scan cache: the repository of the latest `Scan`, taking and returning a `Scan`.
- Version history belongs to the history subdomain: revisions, branches and the code state at a revision. Git is one adapter for it, and a codebase with no version control answers that it has no history.

## Use cases

- Scan the code: compare the last scan's fingerprint with the current code state's, then reuse the cached `Scan` or scan again.
- Detect the languages of the code state.
- Compare two CodeGraphs.

## Scan documents

A scanner emits a scan document. A CLI adapter maps each document into the CodeGraph; no domain type reads or writes the document. Until a scanner emits the full model, the adapter maps what today's documents carry: `ModuleNode`s inferred from paths, and dependencies kept at file level. Each scanner then moves to a scan schema that carries the full model, and the adapter's approximations go as it does.
