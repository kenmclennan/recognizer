import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function servedVersion(json) {
  const version = JSON.parse(json).casks?.[0]?.version;

  if (typeof version !== "string" || version === "") {
    throw new Error("the tap serves no version for the recognizer cask");
  }

  return version;
}

export function tagFor(version) {
  return `v${version}`;
}

export function resolveTag(version, tags) {
  const tag = tagFor(version);

  if (!tags.includes(tag)) {
    throw new Error(
      `the tap serves recognizer ${version} but no tag ${tag} exists`,
    );
  }

  return tag;
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr}`);
  }

  return result.stdout;
}

export function main(exec = run) {
  exec("brew", ["tap", "kenmclennan/tap"]);
  exec("brew", ["trust", "kenmclennan/tap"]);

  const version = servedVersion(
    exec("brew", ["info", "--json=v2", "--cask", "kenmclennan/tap/recognizer"]),
  );

  const tags = exec("git", ["ls-remote", "--tags", "--refs", "origin"])
    .split("\n")
    .map((line) => line.split("\t")[1]?.replace("refs/tags/", ""))
    .filter(Boolean);

  const tag = resolveTag(version, tags);

  console.log(`the tap serves recognizer ${version}; checking out ${tag}`);

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
