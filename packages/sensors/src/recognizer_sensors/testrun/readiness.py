import fcntl
import json
import os
import re
import shlex
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from recognizer_sensors.scans import Scan, read_scans
from recognizer_sensors.settings import Refusal
from recognizer_sensors.shared.repository_copy import copy_repository
from recognizer_sensors.testrun.failures import (
    editable_refusal,
    failing_names,
    mutation_tests_failed,
    outside_the_copy,
    suite_failed,
)
from recognizer_sensors.testrun.reports import (
    LOG,
    Source,
    coverage_counts,
    fresh_reports,
    has_well_formed_report,
    last_meaningful_line,
    read_source,
)
from recognizer_sensors.testrun.suites import (
    Suite,
    directory_of,
    login_shell,
    report_pattern,
    run_suite,
    selected,
    shell_script,
    source_of,
)

PREFIX = "recognizer-check:"

SHELL_TIMEOUT_SECONDS = 60

LOCK_WAIT_SECONDS = 300

LOCK_POLL_SECONDS = 0.1

OUTPUT_LIMIT = 200

SUITE_OUTPUT_LIMIT = 8000

OMITTED_MARKER = "... (earlier output omitted)"

COVERLET = "coverlet.collector"

TEST_SDK = "microsoft.net.test.sdk"

BUILD_PROPERTY_FILES = (
    "Directory.Build.props",
    "Directory.Build.targets",
    "Directory.Packages.props",
)

GRADLE_FILE = re.compile(r"(\.gradle(\.kts)?|\.versions\.toml)$")

SKIPPED_FOLDERS = {"bin", "obj", "node_modules", ".git", ".recognizer", "build", ".venv"}

PYTHON_PROBE = (
    "py=python; command -v python >/dev/null 2>&1 || py=python3; "
    'if command -v "$py" >/dev/null 2>&1; then '
    "for m in pytest coverage pytest_cov; do "
    '"$py" -c "import $m" >/dev/null 2>&1 || echo "' + PREFIX + ' missing $m"; done; '
    "else echo '" + PREFIX + " missing python'; fi"
)

NODE_SCRIPT = (
    "const found = (name) => {"
    " try { import.meta.resolve(name); return true; } catch { return false; } };"
    "const say = (name) => console.log('" + PREFIX + " missing ' + name);"
    "if (!found('{runner}')) say('{runner}');"
    "{extra}"
)

VITEST_EXTRA = (
    "if (!found('@vitest/coverage-v8') && !found('@vitest/coverage-istanbul')) say('coverage');"
)

RUST_PROBE = (
    "cargo llvm-cov --version >/dev/null 2>&1 || echo '" + PREFIX + " missing llvm-cov'; "
    "rustup component list --installed 2>/dev/null | grep -q '^llvm-tools' "
    "|| echo '" + PREFIX + " missing llvm-tools'"
)

PYTHON_GAPS = {
    "pytest": ("pytest-missing", "pytest is not installed in the activated environment"),
    "coverage": ("coverage-missing", "coverage is not installed in the activated environment"),
    "pytest_cov": (
        "pytest-cov-missing",
        "pytest-cov is not installed in the activated environment",
    ),
    "python": ("python-missing", "neither python nor python3 is on the PATH"),
}

TYPESCRIPT_GAPS = {
    "vitest": ("vitest-missing", "vitest is not installed"),
    "coverage": (
        "vitest-coverage-missing",
        "neither @vitest/coverage-v8 nor @vitest/coverage-istanbul is installed",
    ),
    "jest": ("jest-missing", "jest is not installed"),
    "node": ("node-missing", "node is not on the PATH"),
}

RUST_GAPS = {
    "llvm-cov": ("llvm-cov-missing", "cargo-llvm-cov is not installed"),
    "llvm-tools": ("llvm-tools-missing", "the llvm-tools component is not installed"),
}


COVERAGE_RUN = re.compile(r"(^|[\s;&|(])(-m\s+)?coverage\s+run\b")
COVERAGE_CONFIG_FILES = (".coveragerc", "setup.cfg", "tox.ini", "pyproject.toml")
PYTEST_CONFIG_FILES = ("pytest.ini", "pyproject.toml", "setup.cfg", "tox.ini")


def no_contexts_line(name: str) -> str:
    return (
        f"no test contexts: the {name} suite's coverage data records no per-test context, so "
        "Mutation cannot tell which tests cover a line; run the suite through pytest-cov "
        "(pytest --cov=PACKAGE), or set dynamic_context = test_function in the repository's "
        "own coverage configuration; Recognizer changes neither"
    )


def unmatched_contexts_line(name: str, example: str) -> str:
    return (
        f"no matching test contexts: the {name} suite's coverage data records test contexts, "
        f"but none matched a test file (for example {example!r}), so Mutation cannot tell "
        "which tests cover a line; make the recorded context names the test files' paths "
        "or dotted module names; Recognizer changes neither"
    )


def file_names(directory: Path, names: tuple[str, ...], text: str) -> bool:
    for name in names:
        try:
            if text in (directory / name).read_text(encoding="utf-8", errors="replace"):
                return True
        except OSError:
            continue

    return False


def lacks_contexts(suite: Suite, directory: Path) -> bool:
    if suite.language != "python":
        return False

    match = COVERAGE_RUN.search(suite.command)

    if match is None or "pytest" not in suite.command[match.end() :]:
        return False

    if "--cov" in suite.command or "--rcfile" in suite.command:
        return False

    if "COVERAGE_RCFILE" in suite.command or "COVERAGE_RCFILE" in suite.env:
        return False

    if file_names(directory, COVERAGE_CONFIG_FILES, "dynamic_context"):
        return False

    return not file_names(directory, PYTEST_CONFIG_FILES, "--cov")


def mutation_check(
    repository: Path, settings: dict, run: bool, names: list[str] | None = None
) -> tuple[list[dict], list[dict]]:
    carry = tuple(settings.get("carry", ()))
    gaps, notes = check_with_notes(repository, settings, run, names, carry)
    raw = settings.get("suites")

    if raw is None:
        return gaps, notes

    for suite in selected((Suite(**item) for item in raw), names):
        directory = repository / suite.directory

        if directory.is_dir() and lacks_contexts(suite, directory):
            gaps.append(suite_gap("no-test-contexts", suite, no_contexts_line(suite.name)))

    return gaps, notes


def gap(code: str, suite: str | None, line: str) -> dict:
    return {"code": code, "suite": suite, "line": line}


def suite_gap(code: str, suite: Suite, line: str, output: str = "") -> dict:
    found = gap(code, suite.name, f"suite {suite.name}: {line}")

    if output.strip():
        found["output"] = output

    return found


def output_tail(text: str) -> str:
    if len(text) <= SUITE_OUTPUT_LIMIT:
        return text

    cut = text[-SUITE_OUTPUT_LIMIT:]

    if text[-SUITE_OUTPUT_LIMIT - 1] != "\n":
        newline = cut.find("\n")
        cut = cut[newline + 1 :] if newline != -1 else ""

    return f"{OMITTED_MARKER}\n{cut}"


def typescript_probe(suite: Suite) -> str:
    runner = suite.runner or "vitest"
    extra = VITEST_EXTRA if runner == "vitest" else ""
    script = NODE_SCRIPT.replace("{runner}", runner).replace("{extra}", extra)

    return (
        "if command -v node >/dev/null 2>&1; "
        f"then node --input-type=module -e {shlex.quote(script)}; "
        f"else echo '{PREFIX} missing node'; fi"
    )


def probe_of(suite: Suite) -> str:
    probe = {
        "python": PYTHON_PROBE,
        "rust": RUST_PROBE,
    }.get(suite.language)

    if suite.language == "typescript":
        probe = typescript_probe(suite)

    body = f"echo '{PREFIX} start'"

    return body if probe is None else f"{body}; {probe}"


def missing_tools(output: str) -> list[str]:
    tools = []

    for line in output.splitlines():
        line = line.strip()

        if line.startswith(f"{PREFIX} missing "):
            tools.append(line[len(f"{PREFIX} missing ") :].strip())

    return tools


def started(output: str) -> bool:
    return any(line.strip() == f"{PREFIX} start" for line in output.splitlines())


def shell_gap(suite: Suite, output: str, timed_out: bool) -> dict:
    if timed_out:
        reason = f"did not finish within {SHELL_TIMEOUT_SECONDS} seconds"
    else:
        last = last_meaningful_line(
            "\n".join(line for line in output.splitlines() if not line.startswith(PREFIX))
        )
        reason = f"failed: {last[:OUTPUT_LIMIT]}" if last else "failed"

    return suite_gap("activate-failed", suite, f"the activate command {reason}")


def ask_shell(repository: Path, suite: Suite) -> tuple[str, bool, bool]:
    shell = login_shell()

    try:
        result = subprocess.run(
            [shell, "-ilc", shell_script(suite, probe_of(suite))],
            cwd=repository,
            env={**os.environ, **suite.env},
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=SHELL_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as expired:
        output = (expired.stdout or b"").decode("utf-8", errors="replace")

        return output, False, True
    except OSError:
        return "", False, False

    return result.stdout.decode("utf-8", errors="replace"), True, False


def tool_gaps(suite: Suite, tools: list[str]) -> list[dict]:
    table = {
        "python": PYTHON_GAPS,
        "typescript": TYPESCRIPT_GAPS,
        "rust": RUST_GAPS,
    }.get(suite.language, {})

    return [suite_gap(table[tool][0], suite, table[tool][1]) for tool in tools if tool in table]


def package_names(directory: Path) -> set[str]:
    try:
        manifest = json.loads((directory / "package.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()

    if not isinstance(manifest, dict):
        return set()

    names: set[str] = set()

    for key in ("dependencies", "devDependencies"):
        section = manifest.get(key)

        if isinstance(section, dict):
            names.update(section)

    return names


def runner_conflict(suite: Suite, directory: Path) -> list[dict]:
    names = package_names(directory)

    if suite.language == "typescript" and {"vitest", "jest"} <= names:
        return [
            suite_gap(
                "runner-conflict",
                suite,
                "both vitest and jest are listed in package.json, and only one runner is supported",
            )
        ]

    return []


def listed_files(repository: Path, directory: Path) -> list[Path]:
    try:
        result = subprocess.run(
            [
                "git",
                "-C",
                str(repository),
                "ls-files",
                "-z",
                "--cached",
                "--others",
                "--exclude-standard",
                "--",
                str(directory.relative_to(repository)) or ".",
            ],
            capture_output=True,
            check=False,
        )
    except OSError:
        result = None

    if result is not None and result.returncode == 0:
        return [
            repository / name
            for name in result.stdout.decode("utf-8", errors="replace").split("\0")
            if name
        ]

    return walked_files(directory)


def walked_files(directory: Path) -> list[Path]:
    found = []

    for current, folders, names in os.walk(directory):
        folders[:] = [name for name in folders if name not in SKIPPED_FOLDERS]
        found.extend(Path(current) / name for name in names)

    return found


def names_jacoco(path: Path) -> bool:
    try:
        text = path.read_text(encoding="utf-8", errors="replace").lower()
    except OSError:
        return False

    return "jacoco" in text and "xml" in text


def nearest_gradlew(repository: Path, directory: Path) -> Path | None:
    current = directory

    while True:
        wrapper = current / "gradlew"

        if wrapper.is_file() and os.access(wrapper, os.X_OK):
            return wrapper

        if current == repository or repository not in current.parents:
            return None

        current = current.parent


def ancestor_build_files(directory: Path, top: Path) -> list[Path]:
    found = []
    current = directory

    while current != top and top in current.parents:
        current = current.parent
        found.extend(
            path for path in current.iterdir() if path.is_file() and GRADLE_FILE.search(path.name)
        )

    return found


def kotlin_gaps(repository: Path, suite: Suite, directory: Path) -> list[dict]:
    wrapper = nearest_gradlew(repository, directory)

    if wrapper is None:
        return [suite_gap("gradlew-missing", suite, "gradlew is missing or not executable")]

    build_files = [
        path for path in listed_files(repository, directory) if GRADLE_FILE.search(path.name)
    ]
    build_files.extend(ancestor_build_files(directory, wrapper.parent))

    if not any(names_jacoco(path) for path in build_files):
        return [
            suite_gap(
                "jacoco-missing", suite, "the JaCoCo plugin with its XML report is not configured"
            )
        ]

    return []


def names_coverlet(path: Path) -> bool:
    try:
        return COVERLET in path.read_text(encoding="utf-8", errors="replace").lower()
    except OSError:
        return False


def is_test_project(path: Path) -> bool:
    try:
        return TEST_SDK in path.read_text(encoding="utf-8", errors="replace").lower()
    except OSError:
        return False


def inherits_coverlet(repository: Path, directory: Path) -> bool:
    current = directory

    while True:
        if any(names_coverlet(current / name) for name in BUILD_PROPERTY_FILES):
            return True

        if current == repository or repository not in current.parents:
            return False

        current = current.parent


def csharp_gaps(repository: Path, suite: Suite, directory: Path) -> list[dict]:
    gaps = []
    projects = sorted(path for path in walked_files(directory) if path.suffix == ".csproj")

    for project in projects:
        if not is_test_project(project):
            continue

        if names_coverlet(project) or inherits_coverlet(repository, project.parent):
            continue

        shown = project.relative_to(repository).as_posix()
        gaps.append(
            suite_gap(
                "coverlet-missing",
                suite,
                f"the test project {shown} does not reference {COVERLET}",
            )
        )

    return gaps


def file_gaps(repository: Path, suite: Suite, directory: Path) -> list[dict]:
    if suite.language == "kotlin":
        return kotlin_gaps(repository, suite, directory)

    if suite.language == "csharp":
        return csharp_gaps(repository, suite, directory)

    return runner_conflict(suite, directory)


PLAIN_PART = re.compile(
    r"(?:source|\.)\s+[A-Za-z0-9_./~-]*activate"
    r"|nvm use(?:\s+[A-Za-z0-9_.*/-]+)?"
    r"|sdk env"
    r"|conda activate\s+[A-Za-z0-9_./-]+"
)


def is_plain_activation(line: str) -> bool:
    parts = [part.strip() for part in line.split("&&")]

    return all(PLAIN_PART.fullmatch(part) for part in parts)


def unchecked_note(suite: Suite) -> dict:
    return gap(
        "activate-unchecked",
        suite.name,
        f"suite {suite.name}: the activate line is not a plain activation, so its tools were "
        "not checked; a scan runs it, and recognizer sensors check --run checks it",
    )


def check_suite(repository: Path, suite: Suite, run: bool = True) -> tuple[list[dict], list[dict]]:
    directory = repository / suite.directory

    if not directory.is_dir():
        return (
            [
                suite_gap(
                    "directory-missing", suite, f"the directory {suite.directory} does not exist"
                )
            ],
            [],
        )

    if not run and suite.activate and not is_plain_activation(suite.activate):
        return file_gaps(repository, suite, directory), [unchecked_note(suite)]

    output, answered, timed_out = ask_shell(repository, suite)

    if not (answered and started(output)):
        return [shell_gap(suite, output, timed_out)], []

    return [*tool_gaps(suite, missing_tools(output)), *file_gaps(repository, suite, directory)], []


def has_well_formed_jacoco(
    repository: Path, source: Source, files: list[str], started_at: float
) -> bool:
    return source.format == "jacoco" and has_well_formed_report(
        repository, source, files, started_at
    )


def unmatched_gap(suite: Suite, where: str, scanned: bool, output: str = "") -> dict:
    if not scanned:
        return suite_gap(
            "coverage-unmatched",
            suite,
            f"the coverage report at {where} parses, but there is no scan to match it against; "
            "run recognizer scan first",
            output,
        )

    return suite_gap(
        "coverage-unmatched",
        suite,
        f"the coverage report at {where} parses, but its paths match no file in the scan",
        output,
    )


LANGUAGE_NAMES = {
    "python": "Python",
    "typescript": "TypeScript",
    "kotlin": "Kotlin",
    "rust": "Rust",
    "csharp": "C#",
}


def partial_note(suite: Suite, covered: int, expected: int) -> dict:
    language = LANGUAGE_NAMES.get(suite.language, suite.language)
    noun = "file" if expected == 1 else "files"

    return gap(
        "coverage-partial",
        suite.name,
        f"suite {suite.name}: the coverage report covers {covered} of {expected} "
        f"scanned {language} {noun}",
    )


def scan_refusal(
    repository: Path,
    copy: Path,
    suite: Suite,
    returncode: int,
    output: str,
    started_at: float,
    where: str,
) -> dict | None:
    if suite_failed(suite.language, returncode, output):
        names = (
            []
            if suite.language == "csharp"
            else failing_names(
                copy, suite.language, output, directory_of(suite), command=suite.command
            )
        )

        return mutation_tests_failed(suite.name, names, output)

    if suite.language == "python":
        found = outside_the_copy(
            copy, repository, fresh_reports(copy, where, started_at, suite.name)
        )

        if found is not None:
            return editable_refusal(suite.name, found).diagnosis

    return None


def run_gap(
    repository: Path,
    suite: Suite,
    files: list[str],
    stream,
    scans: list[Scan],
    root: Path | None = None,
) -> tuple[dict | None, dict | None]:
    started_at = time.time()
    in_copy = root is not None
    root = repository if root is None else root

    try:
        returncode, output = run_suite(repository, suite, stream, root)
    except Refusal:
        return suite_gap("activate-failed", suite, "the login shell could not be started"), None

    where = report_pattern(suite)
    source = source_of(suite)
    shown = output_tail(output)
    coverage = read_source(root, source, files, started_at)

    if coverage is None:
        cause = f"the suite exited {returncode} and left" if returncode else "the suite left"

        return (
            suite_gap("coverage-missing", suite, f"{cause} no coverage report at {where}", shown),
            None,
        )

    if in_copy and coverage:
        refusal = scan_refusal(repository, root, suite, returncode, output, started_at, where)

        if refusal is not None:
            return suite_gap(refusal["code"], suite, refusal["line"], shown), None

    if not coverage and has_well_formed_jacoco(root, source, files, started_at):
        return unmatched_gap(suite, where, bool(files), shown), None

    if not coverage:
        return (
            suite_gap(
                "coverage-unreadable",
                suite,
                f"the coverage report at {where} does not parse",
                shown,
            ),
            None,
        )

    covered, expected = coverage_counts(coverage, source, suite.language, scans)

    if covered < expected:
        return None, partial_note(suite, covered, expected)

    return None, None


def run_gaps(
    repository: Path, suites: list[Suite], root: Path | None = None
) -> tuple[list[dict], list[dict]]:
    scans = read_scans(repository)
    files = [path for scan in scans for module in scan.modules for path in module.files]
    log = repository / LOG
    log.parent.mkdir(parents=True, exist_ok=True)
    found: list[dict] = []
    notes: list[dict] = []

    with log.open("w", encoding="utf-8") as stream:
        for suite in suites:
            result, note = run_gap(repository, suite, files, stream, scans, root)

            if result is not None:
                found.append(result)

            if note is not None:
                notes.append(note)

    return found, notes


def run_gaps_in_copy(
    repository: Path, suites: list[Suite], carry: tuple[str, ...]
) -> tuple[list[dict], list[dict]]:
    work = Path(tempfile.mkdtemp(prefix="recognizer-check-"))

    try:
        copy = work / "check"
        copy_repository(repository, copy, carry)

        return run_gaps(repository, suites, copy)
    finally:
        shutil.rmtree(work, ignore_errors=True)


def check(
    repository: Path, settings: dict, run: bool, names: list[str] | None = None
) -> list[dict]:
    return check_with_notes(repository, settings, run, names)[0]


def locked(repository: Path) -> int | None:
    descriptor = os.open(repository, os.O_RDONLY)
    deadline = time.monotonic() + LOCK_WAIT_SECONDS

    while True:
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)

            return descriptor
        except BlockingIOError:
            if time.monotonic() >= deadline:
                os.close(descriptor)

                return None

            time.sleep(LOCK_POLL_SECONDS)


def check_with_notes(
    repository: Path,
    settings: dict,
    run: bool,
    names: list[str] | None = None,
    carry: tuple[str, ...] | None = None,
) -> tuple[list[dict], list[dict]]:
    descriptor = locked(repository)

    if descriptor is None:
        return (
            [
                gap(
                    "check-busy",
                    None,
                    "another readiness check in this repository did not finish within "
                    f"{LOCK_WAIT_SECONDS} seconds",
                )
            ],
            [],
        )

    try:
        return checked(repository, settings, run, names, carry)
    finally:
        os.close(descriptor)


def checked(
    repository: Path,
    settings: dict,
    run: bool,
    names: list[str] | None,
    carry: tuple[str, ...] | None = None,
) -> tuple[list[dict], list[dict]]:
    raw = settings.get("suites")

    if raw is None:
        return (
            [
                gap(
                    "no-test-suites",
                    None,
                    "no test suites are configured in .recognizer/config.yaml",
                )
            ],
            [],
        )

    suites = list(selected((Suite(**item) for item in raw), names))
    gaps: list[dict] = []
    clean: list[Suite] = []
    notes: list[dict] = []

    for suite in suites:
        found, unchecked = check_suite(repository, suite, run)
        gaps.extend(found)
        notes.extend(unchecked)

        if not found:
            clean.append(suite)

    if run and carry is None:
        found, run_notes = run_gaps(repository, clean)
        gaps.extend(found)
        notes.extend(run_notes)
    elif run and clean:
        found, run_notes = run_gaps_in_copy(repository, clean, carry)
        gaps.extend(found)
        notes.extend(run_notes)

    return gaps, notes
