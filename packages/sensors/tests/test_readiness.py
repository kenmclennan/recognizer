import fcntl
import json
import os
import re
import shlex
import shutil
import stat
import subprocess
from dataclasses import asdict
from pathlib import Path
from unittest import mock

import pytest
from conftest import REPOSITORY, SHIPPED

from recognizer_sensors.cli import main
from recognizer_sensors.registry import SHIPPED as REGISTRY
from recognizer_sensors.scans import Scan, ScanModule
from recognizer_sensors.shared.repository_copy import plan_listing
from recognizer_sensors.testrun import readiness
from recognizer_sensors.testrun.readiness import (
    check,
    check_with_notes,
    is_plain_activation,
)
from recognizer_sensors.testrun.suites import parse_suites

LCOV = "SF:a.py\nDA:1,1\nend_of_record\n"

STUB_SHELL = '#!/bin/sh\necho started >> "$STUB_LOG"\nexec sh -c "$2"\n'

SILENT_SHELL = '#!/bin/sh\necho started >> "$STUB_LOG"\nexit 0\n'

PYTHON_STUB = '#!/bin/sh\ncase " $STUB_MISSING " in *" ${2#import } "*) exit 1;; esac\nexit 0\n'

NODE_STUB = (
    '#!/bin/sh\nfor n in $STUB_MISSING; do echo "recognizer-check: missing $n"; done\nexit 0\n'
)

CARGO_STUB = '#!/bin/sh\ncase " $STUB_MISSING " in *" llvm-cov "*) exit 1;; esac\nexit 0\n'

RUSTUP_STUB = (
    '#!/bin/sh\ncase " $STUB_MISSING " in *" llvm-tools "*) exit 0;; esac\n'
    "echo llvm-tools-aarch64-apple-darwin\necho rustc-aarch64-apple-darwin\n"
)

REAL_NODE = shutil.which("node")

FIXTURES = REPOSITORY / "fixtures"

EXAMPLES = REPOSITORY / "schema" / "config-examples" / "valid"


def executable(path: Path, text: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    path.chmod(path.stat().st_mode | stat.S_IXUSR)

    return path


@pytest.fixture
def harness(tmp_path, monkeypatch):
    stubs = tmp_path / "stubs"

    for name, text in {
        "python": PYTHON_STUB,
        "node": NODE_STUB,
        "cargo": CARGO_STUB,
        "rustup": RUSTUP_STUB,
    }.items():
        executable(stubs / name, text)

    executable(stubs / "shell", STUB_SHELL)
    log = tmp_path / "shell.log"
    monkeypatch.setenv("SHELL", str(stubs / "shell"))
    monkeypatch.setenv("PATH", f"{stubs}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("STUB_LOG", str(log))
    monkeypatch.setenv("STUB_MISSING", "")

    root = tmp_path / "repo"
    root.mkdir()

    class Harness:
        pass

    found = Harness()
    found.root = root
    found.stubs = stubs
    found.log = log
    found.missing = lambda *names: monkeypatch.setenv("STUB_MISSING", " ".join(names))
    found.silent_shell = lambda: executable(stubs / "shell", SILENT_SHELL)

    return found


def raw(language="python", name="api", directory=".", **overrides):
    suite = {
        "name": name,
        "language": language,
        "directory": directory,
        "command": "true",
        "coverage": {"path": "coverage/lcov.info", "format": "lcov"},
    }

    if language == "typescript":
        suite["runner"] = "vitest"

    return {**suite, **overrides}


def settings_of(*items):
    return {"suites": [asdict(suite) for suite in parse_suites(list(items))]}


def codes(gaps):
    return [item["code"] for item in gaps]


def test_no_suites_gives_one_gap_and_runs_no_suite(harness):
    with mock.patch.object(readiness, "run_suite") as run_suite:
        gaps = check(harness.root, {"suites": None}, True)

    assert gaps == [
        {
            "code": "no-test-suites",
            "suite": None,
            "line": "no test suites are configured in .recognizer/config.yaml",
        }
    ]
    run_suite.assert_not_called()


@pytest.mark.parametrize(
    ("missing", "code", "sentence"),
    [
        ("pytest_cov", "pytest-cov-missing", "pytest-cov is not installed"),
        ("pytest", "pytest-missing", "pytest is not installed"),
        ("coverage", "coverage-missing", "coverage is not installed"),
    ],
)
def test_a_python_suite_missing_a_tool_gives_that_gap(harness, missing, code, sentence):
    harness.missing(missing)

    gaps = check(harness.root, settings_of(raw()), False)

    assert gaps == [
        {
            "code": code,
            "suite": "api",
            "line": f"suite api: {sentence} in the activated environment",
        }
    ]
    assert harness.log.read_text() == "started\n"


def test_a_python_suite_with_every_tool_has_no_gap(harness):
    assert check(harness.root, settings_of(raw()), False) == []


@pytest.mark.parametrize(
    ("runner", "missing", "code", "line"),
    [
        ("vitest", "vitest", "vitest-missing", "suite web: vitest is not installed"),
        (
            "vitest",
            "coverage",
            "vitest-coverage-missing",
            "suite web: neither @vitest/coverage-v8 nor @vitest/coverage-istanbul is installed",
        ),
        ("jest", "jest", "jest-missing", "suite web: jest is not installed"),
    ],
)
def test_a_typescript_suite_missing_its_runner_tooling_gives_that_gap(
    harness, runner, missing, code, line
):
    harness.missing(missing)

    gaps = check(harness.root, settings_of(raw("typescript", name="web", runner=runner)), False)

    assert [(item["code"], item["line"]) for item in gaps] == [(code, line)]


def test_a_typescript_suite_listing_vitest_and_jest_is_a_runner_conflict(harness):
    (harness.root / "web").mkdir()
    (harness.root / "web" / "package.json").write_text(
        json.dumps({"devDependencies": {"vitest": "1", "jest": "1"}})
    )

    gaps = check(harness.root, settings_of(raw("typescript", name="web", directory="web")), False)

    assert gaps == [
        {
            "code": "runner-conflict",
            "suite": "web",
            "line": "suite web: both vitest and jest are listed in package.json, "
            "and only one runner is supported",
        }
    ]


@pytest.mark.skipif(REAL_NODE is None, reason="node is not installed")
def test_the_node_probe_reports_packages_node_cannot_resolve(harness, monkeypatch):
    executable(harness.stubs / "node", f'#!/bin/sh\nexec "{REAL_NODE}" "$@"\n')
    (harness.root / "web").mkdir()

    gaps = check(harness.root, settings_of(raw("typescript", name="web", directory="web")), False)

    assert codes(gaps) == ["vitest-missing", "vitest-coverage-missing"]


@pytest.mark.parametrize(
    ("missing", "code", "line"),
    [
        ("llvm-cov", "llvm-cov-missing", "suite core: cargo-llvm-cov is not installed"),
        (
            "llvm-tools",
            "llvm-tools-missing",
            "suite core: the llvm-tools component is not installed",
        ),
    ],
)
def test_a_rust_suite_missing_a_tool_gives_that_gap(harness, missing, code, line):
    harness.missing(missing)

    gaps = check(harness.root, settings_of(raw("rust", name="core")), False)

    assert [(item["code"], item["line"]) for item in gaps] == [(code, line)]


def test_a_rust_suite_with_the_target_named_llvm_tools_component_is_ready(harness):
    assert check(harness.root, settings_of(raw("rust", name="core")), False) == []


def kotlin_repository(harness, build_file, wrapper=True):
    app = harness.root / "app"
    app.mkdir()
    shutil.copy(build_file, app / "build.gradle.kts")

    if wrapper:
        executable(app / "gradlew", "#!/bin/sh\n")


def test_the_jacoco_text_check_reads_the_committed_fixtures(harness):
    kotlin_repository(harness, FIXTURES / "mutation" / "kotlin" / "build.gradle.kts")
    settings = settings_of(raw("kotlin", name="app", directory="app"))

    assert check(harness.root, settings, False) == []

    shutil.copy(
        FIXTURES / "kotlin" / "sample" / "app" / "build.gradle.kts",
        harness.root / "app" / "build.gradle.kts",
    )

    assert codes(check(harness.root, settings, False)) == ["jacoco-missing"]


def test_a_kotlin_suite_without_an_executable_gradlew_gives_that_gap(harness):
    kotlin_repository(harness, FIXTURES / "mutation" / "kotlin" / "build.gradle.kts", wrapper=False)

    gaps = check(harness.root, settings_of(raw("kotlin", name="app", directory="app")), False)

    assert gaps == [
        {
            "code": "gradlew-missing",
            "suite": "app",
            "line": "suite app: gradlew is missing or not executable",
        }
    ]


def test_a_kotlin_module_suite_uses_the_gradlew_at_the_repository_root(harness):
    kotlin_repository(harness, FIXTURES / "mutation" / "kotlin" / "build.gradle.kts", wrapper=False)
    executable(harness.root / "gradlew", "#!/bin/sh\n")

    gaps = check(harness.root, settings_of(raw("kotlin", name="app", directory="app")), False)

    assert gaps == []


def test_a_kotlin_module_suite_reads_jacoco_from_the_root_build_file(harness):
    app = harness.root / "app"
    app.mkdir()
    shutil.copy(
        FIXTURES / "kotlin" / "sample" / "app" / "build.gradle.kts", app / "build.gradle.kts"
    )
    shutil.copy(
        FIXTURES / "mutation" / "kotlin" / "build.gradle.kts", harness.root / "build.gradle.kts"
    )
    executable(harness.root / "gradlew", "#!/bin/sh\n")
    settings = settings_of(raw("kotlin", name="app", directory="app"))

    assert check(harness.root, settings, False) == []

    (harness.root / "build.gradle.kts").unlink()

    assert codes(check(harness.root, settings, False)) == ["jacoco-missing"]


def test_a_kotlin_module_suite_with_no_gradlew_up_to_the_root_keeps_the_gap(harness):
    kotlin_repository(harness, FIXTURES / "mutation" / "kotlin" / "build.gradle.kts", wrapper=False)

    gaps = check(harness.root, settings_of(raw("kotlin", name="app", directory="app")), False)

    assert codes(gaps) == ["gradlew-missing"]


def csharp_project(root, relative, text):
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


TEST_PROJECT = '<Project><ItemGroup><PackageReference Include="Microsoft.NET.Test.Sdk" />{extra}'
TEST_PROJECT += "</ItemGroup></Project>"


def test_a_csharp_test_project_without_coverlet_gives_one_gap_each(harness):
    csharp_project(
        harness.root,
        "tests/Shop.Tests/Shop.Tests.csproj",
        TEST_PROJECT.format(extra=""),
    )
    csharp_project(
        harness.root,
        "tests/Other.Tests/Other.Tests.csproj",
        TEST_PROJECT.format(extra='<PackageReference Include="coverlet.collector" />'),
    )

    gaps = check(harness.root, settings_of(raw("csharp", name="tests", directory="tests")), False)

    assert gaps == [
        {
            "code": "coverlet-missing",
            "suite": "tests",
            "line": "suite tests: the test project tests/Shop.Tests/Shop.Tests.csproj "
            "does not reference coverlet.collector",
        }
    ]


def test_a_csharp_project_inheriting_coverlet_or_not_a_test_project_gives_no_gap(harness):
    csharp_project(
        harness.root,
        "tests/Shop.Tests/Shop.Tests.csproj",
        TEST_PROJECT.format(extra=""),
    )
    csharp_project(
        harness.root, "tests/Directory.Build.props", "<Project>coverlet.collector</Project>"
    )
    csharp_project(harness.root, "tests/Lib/Lib.csproj", "<Project />")

    gaps = check(harness.root, settings_of(raw("csharp", name="tests", directory="tests")), False)

    assert gaps == []


def test_a_csharp_project_without_the_test_sdk_is_not_a_test_project(harness):
    csharp_project(harness.root, "tests/Lib/Lib.csproj", "<Project />")

    assert (
        check(harness.root, settings_of(raw("csharp", name="tests", directory="tests")), False)
        == []
    )


def test_a_shell_that_prints_nothing_is_an_activate_failure_after_the_stub_started(harness):
    harness.silent_shell()

    gaps = check(harness.root, settings_of(raw()), False)

    assert harness.log.read_text() == "started\n"
    assert codes(gaps) == ["activate-failed"]
    assert gaps[0]["suite"] == "api"
    assert gaps[0]["line"].startswith("suite api: the activate command failed")


def test_a_failing_activate_names_its_last_output_line_and_skips_the_tool_check(harness):
    harness.missing("pytest")

    gaps = check(
        harness.root,
        settings_of(raw(activate=". no-such/bin/activate")),
        False,
    )

    assert codes(gaps) == ["activate-failed"]
    assert gaps[0]["suite"] == "api"
    assert gaps[0]["line"].startswith("suite api: the activate command failed:")
    assert "no-such/bin/activate" in gaps[0]["line"]


def test_an_activate_that_installs_is_not_run_by_the_check(harness):
    marker = harness.root / "installed"

    gaps, notes = check_with_notes(
        harness.root,
        settings_of(raw(activate=f"touch {marker} && source .venv/bin/activate")),
        False,
    )

    assert not marker.exists()
    assert not harness.log.exists()
    assert gaps == []
    assert [(item["code"], item["suite"]) for item in notes] == [("activate-unchecked", "api")]


def test_the_unchecked_note_names_the_suite_and_leaves_static_checks_running(harness):
    kotlin_repository(harness, FIXTURES / "mutation" / "kotlin" / "build.gradle.kts", wrapper=False)

    gaps, notes = check_with_notes(
        harness.root,
        settings_of(raw("kotlin", name="app", directory="app", activate="make env")),
        False,
    )

    assert codes(gaps) == ["gradlew-missing"]
    assert [item["code"] for item in notes] == ["activate-unchecked"]
    assert notes[0]["line"].startswith("suite app: the activate line is not a plain activation")
    assert not harness.log.exists()


@pytest.mark.parametrize(
    ("line", "plain"),
    [
        ("source .venv/bin/activate", True),
        ("source ../../.venv/bin/activate", True),
        ("nvm use", True),
        ("nvm use 20", True),
        ("sdk env", True),
        ("conda activate rec", True),
        ("nvm use 20 && source .venv/bin/activate", True),
        (". .venv/bin/activate", True),
        ("source /abs/dir/bin/activate", True),
        ("uv venv .venv && uv pip install pytest && source .venv/bin/activate", False),
        ("npm install --no-save vitest && nvm use", False),
        ("true", False),
        ("export PATH=/x:$PATH", False),
        ("echo x; false", False),
        ("source .venv/bin/activate; pip install pytest", False),
        ("source $(make env)/bin/activate", False),
        ("pytest() { x; }", False),
    ],
)
def test_which_activate_lines_are_plain(line, plain):
    assert is_plain_activation(line) is plain


def test_a_plain_activation_still_runs_and_its_tools_are_checked(harness):
    (harness.root / ".venv" / "bin").mkdir(parents=True)
    (harness.root / ".venv" / "bin" / "activate").write_text("")
    harness.missing("pytest")

    gaps, notes = check_with_notes(
        harness.root, settings_of(raw(activate=". .venv/bin/activate")), False
    )

    assert codes(gaps) == ["pytest-missing"]
    assert notes == []
    assert harness.log.read_text() == "started\n"


def test_run_executes_a_non_plain_activate(harness):
    (harness.root / ".venv" / "bin").mkdir(parents=True)
    (harness.root / ".venv" / "bin" / "activate").write_text("")
    marker = harness.root / "ran"

    check_with_notes(
        harness.root,
        settings_of(raw(activate=f"touch {marker} && source .venv/bin/activate")),
        True,
    )

    assert marker.exists()


def test_a_second_check_waits_for_the_first_then_reports_busy(harness, monkeypatch):
    monkeypatch.setattr(readiness, "LOCK_WAIT_SECONDS", 0.3)
    descriptor = os.open(harness.root, os.O_RDONLY)
    fcntl.flock(descriptor, fcntl.LOCK_EX)

    try:
        gaps, notes = check_with_notes(harness.root, settings_of(raw()), False)

        assert codes(gaps) == ["check-busy"]
        assert gaps[0]["suite"] is None
        assert notes == []
        assert not harness.log.exists()
    finally:
        fcntl.flock(descriptor, fcntl.LOCK_UN)
        os.close(descriptor)

    gaps, _ = check_with_notes(harness.root, settings_of(raw()), False)

    assert "check-busy" not in codes(gaps)
    assert harness.log.exists()


def test_the_check_leaves_no_lock_file(harness):
    before = sorted(path.name for path in harness.root.iterdir())

    check_with_notes(harness.root, settings_of(raw()), False)

    assert sorted(path.name for path in harness.root.iterdir()) == before


def test_the_committed_examples_use_only_plain_activations():
    lines = [
        line.split("activate:", 1)[1].strip()
        for path in sorted(EXAMPLES.glob("*.yaml"))
        for line in path.read_text().splitlines()
        if "activate:" in line
    ]

    assert len(lines) == 4
    assert all(is_plain_activation(line) for line in lines)


def test_a_shell_that_does_not_finish_in_time_reads_as_a_timeout(harness, monkeypatch):
    executable(harness.stubs / "shell", "#!/bin/sh\nsleep 5\n")
    monkeypatch.setattr(readiness, "SHELL_TIMEOUT_SECONDS", 0.2)

    gaps = check(harness.root, settings_of(raw()), False)

    assert gaps[0]["line"] == "suite api: the activate command did not finish within 0.2 seconds"


def test_a_missing_directory_is_one_gap_and_no_shell_starts(harness):
    gaps = check(harness.root, settings_of(raw(directory="services/api")), False)

    assert gaps == [
        {
            "code": "directory-missing",
            "suite": "api",
            "line": "suite api: the directory services/api does not exist",
        }
    ]
    assert not harness.log.exists()


def test_three_suites_give_exactly_the_two_gaps_of_the_suites_that_have_one(harness):
    (harness.root / "ready").mkdir()
    (harness.root / "broken").mkdir()
    harness.missing("pytest_cov")
    settings = settings_of(
        raw("rust", name="ready", directory="ready"),
        raw(name="broken", directory="broken"),
        raw(name="absent", directory="absent"),
    )

    gaps = check(harness.root, settings, False)

    assert [(item["suite"], item["code"]) for item in gaps] == [
        ("broken", "pytest-cov-missing"),
        ("absent", "directory-missing"),
    ]
    assert "ready" not in json.dumps(gaps)


def run_settings(command, **overrides):
    return settings_of(raw(command=command, **overrides))


WRITES_LCOV = f"mkdir -p coverage && printf '%s' '{LCOV}' > coverage/lcov.info"


def prepared(harness):
    (harness.root / "a.py").write_text("x = 1\n")


def test_a_suite_that_leaves_a_parseable_report_is_ready_under_run(harness):
    prepared(harness)

    assert check(harness.root, run_settings(WRITES_LCOV), True) == []


def test_a_nested_suite_with_a_root_cache_report_is_ready_under_run(harness):
    prepared(harness)
    (harness.root / "core").mkdir()
    report = ".recognizer/cache/coverage/core/lcov.info"
    command = f"mkdir -p ../.recognizer/cache/coverage/core && printf '%s' '{LCOV}' > ../{report}"
    settings = settings_of(
        raw(
            name="core",
            directory="core",
            command=command,
            coverage={"path": report, "format": "lcov"},
        )
    )

    assert check(harness.root, settings, True) == []


def test_a_nested_suite_that_writes_nothing_names_the_root_cache_path(harness):
    (harness.root / "core").mkdir()
    report = ".recognizer/cache/coverage/core/lcov.info"
    settings = settings_of(
        raw(
            name="core",
            directory="core",
            command="true",
            coverage={"path": report, "format": "lcov"},
        )
    )

    gaps = check(harness.root, settings, True)

    assert gaps[0]["line"] == f"suite core: the suite left no coverage report at {report}"


def test_a_suite_that_writes_nothing_and_exits_one_gives_coverage_missing_with_its_status(
    harness,
):
    gaps = check(harness.root, run_settings("exit 1"), True)

    assert gaps == [
        {
            "code": "coverage-missing",
            "suite": "api",
            "line": "suite api: the suite exited 1 and left no coverage report "
            "at coverage/lcov.info",
        }
    ]


def test_a_suite_that_writes_nothing_and_exits_one_carries_its_output(harness):
    gaps = check(harness.root, run_settings("echo engine not built; exit 1"), True)

    assert gaps[0]["code"] == "coverage-missing"
    assert "engine not built" in gaps[0]["output"]


def test_two_suites_each_carry_only_their_own_output(harness):
    settings = settings_of(
        raw(name="first", command="echo alpha-word; exit 1"),
        raw(name="second", command="echo beta-word; exit 1"),
    )

    gaps = check(harness.root, settings, True)
    outputs = {item["suite"]: item["output"] for item in gaps}

    assert "alpha-word" in outputs["first"]
    assert "beta-word" not in outputs["first"]
    assert "beta-word" in outputs["second"]
    assert "alpha-word" not in outputs["second"]


def test_a_long_output_is_cut_to_its_tail(harness):
    command = "i=0; while [ $i -lt 1500 ]; do echo line-$i-padding; i=$((i+1)); done; echo last-line; exit 1"

    gaps = check(harness.root, run_settings(command), True)
    output = gaps[0]["output"]

    assert output.startswith(readiness.OMITTED_MARKER + "\n")
    assert len(output) <= readiness.SUITE_OUTPUT_LIMIT + len(readiness.OMITTED_MARKER) + 1
    assert output.endswith("last-line\n")


def test_a_failing_suite_that_prints_nothing_carries_no_output_key(harness):
    gaps = check(harness.root, run_settings("exit 1"), True)

    assert "output" not in gaps[0]


def test_a_suite_that_writes_nothing_and_exits_zero_omits_the_status(harness):
    gaps = check(harness.root, run_settings("true"), True)

    assert gaps[0]["line"] == "suite api: the suite left no coverage report at coverage/lcov.info"


def test_a_suite_that_writes_an_unparseable_report_gives_coverage_unreadable(harness):
    gaps = check(
        harness.root,
        run_settings("mkdir -p coverage && echo 'not lcov' > coverage/lcov.info"),
        True,
    )

    assert gaps == [
        {
            "code": "coverage-unreadable",
            "suite": "api",
            "line": "suite api: the coverage report at coverage/lcov.info does not parse",
        }
    ]


JACOCO = (
    "<report name='x'><package name='com/acme'><sourcefile name='A.kt'>"
    "<line nr='1' mi='0' ci='2'/></sourcefile></package></report>"
)


def jacoco_run_settings(harness, text):
    shutil.copy(
        FIXTURES / "mutation" / "kotlin" / "build.gradle.kts",
        harness.root / "build.gradle.kts",
    )
    executable(harness.root / "gradlew", "#!/bin/sh\n")

    return settings_of(
        raw(
            "kotlin",
            name="app",
            command=f"mkdir -p build && printf '%s' \"{text}\" > build/jacoco.xml",
            coverage={"path": "build/jacoco.xml", "format": "jacoco"},
        )
    )


def test_a_malformed_jacoco_report_keeps_coverage_unreadable(harness):
    gaps = check(harness.root, jacoco_run_settings(harness, "<report"), True)

    assert gaps == [
        {
            "code": "coverage-unreadable",
            "suite": "app",
            "line": "suite app: the coverage report at build/jacoco.xml does not parse",
        }
    ]


def test_a_well_formed_jacoco_report_with_no_scan_asks_for_a_scan(harness):
    gaps = check(harness.root, jacoco_run_settings(harness, JACOCO), True)

    assert gaps == [
        {
            "code": "coverage-unmatched",
            "suite": "app",
            "line": "suite app: the coverage report at build/jacoco.xml parses, but there is "
            "no scan to match it against; run recognizer scan first",
        }
    ]


def test_a_well_formed_jacoco_report_matching_no_scanned_file_says_so(harness):
    other = Scan(
        language="kotlin", modules=(ScanModule(id="b/B.kt", files=("b/B.kt",)),), modified=False
    )

    with mock.patch.object(readiness, "read_scans", return_value=[other]):
        gaps = check(harness.root, jacoco_run_settings(harness, JACOCO), True)

    assert gaps == [
        {
            "code": "coverage-unmatched",
            "suite": "app",
            "line": "suite app: the coverage report at build/jacoco.xml parses, but its paths "
            "match no file in the scan",
        }
    ]


def test_a_failing_suite_with_a_parseable_report_is_not_a_gap(harness):
    prepared(harness)

    assert check(harness.root, run_settings(f"{WRITES_LCOV}; exit 1"), True) == []


def test_a_suite_with_an_earlier_gap_is_not_run(harness):
    harness.missing("pytest")
    marker = harness.root / "ran"

    gaps = check(harness.root, run_settings(f"touch {marker}"), True)

    assert codes(gaps) == ["pytest-missing"]
    assert not marker.exists()


def test_no_suite_command_starts_without_run(harness):
    marker = harness.root / "ran"

    assert check(harness.root, run_settings(f"touch {marker}"), False) == []
    assert not marker.exists()


def parse_example(path: Path) -> list[dict]:
    suites: list[dict] = []
    nested: dict | None = None

    for line in path.read_text().splitlines():
        if not line.strip() or line.startswith("tests:"):
            continue

        indent = len(line) - len(line.lstrip())
        text = line.strip()

        if text.startswith("- "):
            suites.append({})
            text = text[2:]
            indent = 4
            nested = None

        key, _, value = text.partition(":")
        value = value.strip().strip('"')

        if indent == 4:
            if value == "":
                nested = suites[-1].setdefault(key, {})
            else:
                suites[-1][key] = value
                nested = None
        elif nested is not None:
            nested[key] = value

    return suites


def test_the_committed_five_language_example_parses_and_gives_only_per_language_file_gaps(
    harness,
):
    items = parse_example(EXAMPLES / "tests-five-languages.yaml")

    for item in items:
        item.pop("activate", None)

    settings = {"suites": [asdict(suite) for suite in parse_suites(items)]}

    assert [item["name"] for item in settings["suites"]] == ["api", "web", "jvm", "engine", "shop"]

    gaps = check(harness.root, settings, False)

    assert sorted(codes(gaps)) == ["directory-missing"] * 5

    for suite in settings["suites"]:
        (harness.root / suite["directory"]).mkdir()

    gaps = check(harness.root, settings, False)

    assert [(item["suite"], item["code"]) for item in gaps] == [
        ("jvm", "gradlew-missing"),
    ]

    executable(harness.root / "jvm" / "gradlew", "#!/bin/sh\n")
    gaps = check(harness.root, settings, False)

    assert [(item["suite"], item["code"]) for item in gaps] == [("jvm", "jacoco-missing")]


def test_the_committed_python_activate_example_gives_only_directory_missing_until_created(
    harness,
):
    items = parse_example(EXAMPLES / "tests-python-activate.yaml")
    items[0]["activate"] = "true"
    settings = {"suites": [asdict(suite) for suite in parse_suites(items)]}

    assert codes(check(harness.root, settings, False)) == ["directory-missing"]

    (harness.root / "service").mkdir()

    assert check(harness.root, settings, False) == []


def run_cli(args, capsys):
    status = main(args)
    out = capsys.readouterr().out

    return status, out


def test_the_check_flag_needs_no_commit(tmp_path, capsys):
    status, out = run_cli(["crap", "check", "--repository", str(tmp_path)], capsys)

    assert status == 0
    assert json.loads(out)["gaps"] != []


def test_thresholds_answers_check_with_exit_two_and_no_document(tmp_path, capsys, plain_sensor):
    status, out = run_cli([plain_sensor, "check", "--repository", str(tmp_path)], capsys)

    assert status == 2
    assert out == ""


def test_the_check_flag_prints_gaps_runs_no_tests_and_writes_nothing(tmp_path, capsys):
    before = sorted(path.name for path in tmp_path.iterdir())

    status, out = run_cli(["crap", "check", "--repository", str(tmp_path)], capsys)

    assert status == 0
    assert codes(json.loads(out)["gaps"]) == ["no-test-suites"]
    assert sorted(path.name for path in tmp_path.iterdir()) == before


def test_the_crap_check_prints_the_no_suites_gap_and_runs_nothing(harness, capsys):
    status, out = run_cli(["crap", "check", "--repository", str(harness.root)], capsys)

    assert status == 0
    assert json.loads(out) == {
        "gaps": [
            {
                "code": "no-test-suites",
                "suite": None,
                "line": "no test suites are configured in .recognizer/config.yaml",
            }
        ],
        "notes": [],
    }
    assert not harness.log.exists()


def test_only_crap_and_mutation_have_a_test_check():
    checking = sorted(name for name, sensor in REGISTRY.items() if sensor.runs_tests)

    assert checking == ["crap", "mutation"]
    assert sorted(json.loads(SHIPPED.read_text())) == sorted(REGISTRY)
    assert sorted(name for name, sensor in REGISTRY.items() if sensor.guide is not None) == checking
    assert (
        REGISTRY["crap"].check is readiness.check_with_notes
        and REGISTRY["mutation"].check is readiness.mutation_check
    )


def coverage_run_settings(command="coverage run -m pytest"):
    return json.dumps({"tests": [raw(command=command)]})


def test_the_mutation_check_lists_the_no_test_contexts_gap_and_the_crap_check_does_not(
    harness, capsys
):
    harness.root.mkdir(exist_ok=True)
    args = ["check", "--repository", str(harness.root), "--settings", coverage_run_settings()]

    status, out = run_cli(["mutation", *args], capsys)

    assert status == 0
    found = [item for item in json.loads(out)["gaps"] if item["code"] == "no-test-contexts"]
    assert [item["suite"] for item in found] == ["api"]
    assert "dynamic_context = test_function" in found[0]["line"]

    status, out = run_cli(["crap", *args], capsys)

    assert status == 0
    assert "no-test-contexts" not in out


def test_the_check_over_this_repositorys_sensors_suite_reports_exactly_one_gap():
    root = Path(__file__).resolve().parents[1]
    suite = parse_suites([raw(directory="sensors", command="coverage run -m pytest")])[0]

    assert readiness.lacks_contexts(suite, root)


def test_the_guide_of_mutation_names_the_context_requirement_and_both_fixes(capsys):
    status, out = run_cli(["mutation", "guide"], capsys)

    assert status == 0
    assert "dynamic_context = test_function" in out
    assert "pytest --cov" in out
    assert "carry" in out
    assert "PYTHONPATH" in out
    assert "pythonpath" not in out
    assert "pyproject.toml" not in out


def test_the_guide_of_mutation_states_what_a_blank_budget_and_worker_count_mean(capsys):
    _, out = run_cli(["mutation", "guide"], capsys)
    _, crap_out = run_cli(["crap", "guide"], capsys)

    for text in (
        "no time budget: the run continues until it finishes",
        "half the machine's cores, fewer if free memory is short",
    ):
        assert text in out
        assert text not in crap_out


def test_the_guide_of_mutation_names_carry_and_the_import_path_fix_in_recognizer_config(capsys):
    status, out = run_cli(["mutation", "guide"], capsys)

    assert status == 0
    assert "carry" in out
    assert "PYTHONPATH" in out
    assert "pythonpath" not in out
    assert "pyproject.toml" not in out


def guide_text(capsys):
    status, out = run_cli(["crap", "guide"], capsys)

    assert status == 0

    return out


BINDING_SUITES = (
    (
        "python",
        "pytest --cov=src --cov-report=lcov:.recognizer/cache/coverage/api/lcov.info",
        ".recognizer/cache/coverage/api/lcov.info",
    ),
    (
        "typescript",
        "npx vitest run --coverage --coverage.reporter=lcov --coverage.reportsDirectory=.recognizer/cache/coverage/web",
        ".recognizer/cache/coverage/web/lcov.info",
    ),
    (
        "typescript",
        "npx jest --coverage --coverageReporters=lcov --coverageDirectory=.recognizer/cache/coverage/web",
        ".recognizer/cache/coverage/web/lcov.info",
    ),
    (
        "kotlin",
        "./gradlew cleanTest test jacocoTestReport",
        "build/reports/jacoco/test/jacocoTestReport.xml",
    ),
    (
        "rust",
        "cargo llvm-cov --lcov --output-path .recognizer/cache/coverage/core/lcov.info",
        ".recognizer/cache/coverage/core/lcov.info",
    ),
    (
        "csharp",
        'dotnet test tests --collect:"XPlat Code Coverage;Format=lcov"',
        "tests/TestResults/*/coverage.info",
    ),
    (
        "kotlin",
        "./gradlew cleanTest test jacocoTestReport",
        "**/build/reports/jacoco/test/jacocoTestReport.xml",
    ),
    (
        "rust",
        "cargo llvm-cov --workspace --lcov --output-path .recognizer/cache/coverage/core/lcov.info",
        ".recognizer/cache/coverage/core/lcov.info",
    ),
    (
        "rust",
        "cargo llvm-cov --lcov --output-path ../../.recognizer/cache/coverage/ignore/lcov.info",
        ".recognizer/cache/coverage/ignore/lcov.info",
    ),
    (
        "typescript",
        "npx vitest run --config ../../vitest.config.ts --coverage --coverage.reporter=lcov "
        "--coverage.reportsDirectory=../../.recognizer/cache/coverage/web",
        ".recognizer/cache/coverage/web/lcov.info",
    ),
    (
        "csharp",
        'dotnet test --collect:"XPlat Code Coverage;Format=lcov"',
        "**/TestResults/*/coverage.info",
    ),
)


COMMAND_LINE = "  recognizer config "


def config_lines(out):
    return [shlex.split(line)[2:] for line in out.splitlines() if line.startswith(COMMAND_LINE)]


def suites_of(out):
    suites = []
    previous = None

    for line in out.splitlines():
        if not line.startswith(COMMAND_LINE):
            previous = None

            continue

        words = shlex.split(line)[2:]
        is_suite_line = words[0].startswith("tests.")

        if is_suite_line and previous is not True:
            suites.append([])

        if is_suite_line:
            suites[-1].append(words)

        previous = is_suite_line

    return suites


def test_the_guide_registers_crap_under_sensors(capsys):
    out = guide_text(capsys)

    assert ["--add-section", "sensors.crap"] in config_lines(out)
    assert "  recognizer config --add-section sensors.crap\n" in out


def test_the_guide_registers_crap_and_mutation_with_add_section_where_nothing_is_carried(capsys):
    out = guide_text(capsys)
    headings = {"kotlin": "Kotlin:", "rust": "Rust:", "csharp": "C#:"}

    for language, heading in headings.items():
        block = out.split(f"\n{heading}\n\n")[1].split("\n\n")[0] + "\n"

        assert "  recognizer config --add-section sensors.crap\n" in block, language
        assert "  recognizer config --add-section sensors.mutation\n" in block, language

    assert "  recognizer config --add sensors.mutation.carry .venv\n" in out


def test_the_guide_states_the_sensor_order_plainly(capsys):
    out = " ".join(guide_text(capsys).split())

    assert "recognizer config --add-section sensors.<name> registers one with its defaults" in out
    assert (
        "C.R.A.P. and Mutation read no overlay of each other's: register them in either order"
        in out
    )


def test_the_guide_registers_every_shipped_sensor(capsys):
    out = guide_text(capsys)
    names = json.loads(SHIPPED.read_text())
    lines = config_lines(out)

    assert names

    for name in names:
        assert any(
            re.fullmatch(rf"sensors\.{name}(\..*)?", arg) for words in lines for arg in words
        ), name


def test_the_guide_names_both_format_values(capsys):
    out = guide_text(capsys)
    formats = {words[1] for words in config_lines(out) if words[0].endswith(".coverage.format")}

    assert formats == {"lcov", "jacoco"}
    assert "takes exactly two values" in out


def test_the_guide_has_a_suite_for_each_language_and_both_typescript_runners(capsys):
    out = guide_text(capsys)
    arguments = [words for words in config_lines(out) if words[0].startswith("tests.")]
    languages = [words[1] for words in config_lines(out) if words[0].endswith(".language")]
    runners = [words[1] for words in config_lines(out) if words[0].endswith(".runner")]

    assert arguments
    assert sorted(set(languages)) == ["csharp", "kotlin", "python", "rust", "typescript"]
    assert sorted(runners) == ["jest", "vitest", "vitest"]


def test_the_guide_carries_each_measured_command_and_path_verbatim(capsys):
    out = guide_text(capsys)
    lines = config_lines(out)
    commands = [words[1] for words in lines if words[0].endswith(".command")]
    paths = [words[1] for words in lines if words[0].endswith(".coverage.path")]

    assert commands == [command for _, command, _ in BINDING_SUITES]
    assert paths == [path for _, _, path in BINDING_SUITES]


def test_the_guide_gives_kotlin_jacoco_and_every_other_suite_lcov(capsys):
    out = guide_text(capsys)
    suites = suites_of(out)
    pairs = [
        (
            next(words[1] for words in suite if words[0].endswith(".language")),
            next(words[1] for words in suite if words[0].endswith(".coverage.format")),
        )
        for suite in suites
    ]

    assert [language for language, _ in pairs] == [language for language, _, _ in BINDING_SUITES]

    for language, fmt in pairs:
        assert fmt == ("jacoco" if language == "kotlin" else "lcov")


def test_the_guide_keeps_the_single_project_suites_and_adds_five_multi_project_ones(capsys):
    suites = suites_of(guide_text(capsys))

    assert len(suites) == len(BINDING_SUITES) == 11

    languages = [next(w[1] for w in suite if w[0].endswith(".language")) for suite in suites]
    formats = [next(w[1] for w in suite if w[0].endswith(".coverage.format")) for suite in suites]
    directories = [next(w[1] for w in suite if w[0].endswith(".directory")) for suite in suites]
    last = suites[6:]

    assert languages[6:] == ["kotlin", "rust", "rust", "typescript", "csharp"]
    assert formats[6:] == ["jacoco", "lcov", "lcov", "lcov", "lcov"]
    assert directories[6:8] == [".", "."]
    assert all(directory not in (".", "") for directory in directories[8:10])
    assert directories[10] == "."
    assert ["vitest"] == [w[1] for w in last[3] if w[0].endswith(".runner")]


def test_the_guide_states_the_multi_project_facts(capsys):
    out = guide_text(capsys)
    flat = " ".join(out.split())

    assert "Repositories with more than one project:" in out

    for fact in ("**/build/reports/jacoco", "--workspace", "--config ../../vitest.config.ts"):
        assert fact in out

    assert "A suite per Gradle module also works: the readiness check uses the nearest" in flat
    assert ":moshi:cleanTest :moshi:test :moshi:jacocoTestReport" in flat
    assert "ready does not say the whole workspace was covered" in flat

    for fact in (
        "inside each test project",
        "one per target framework",
        "A suite per test project also works",
        "Directory.Packages.props",
        "PackageVersion entry there",
        "fails restore with NU1008",
    ):
        assert fact in flat

    assert "TestFrameworks" not in out
    assert (
        "pythonpath"
        not in out.split("Repositories with more than one project:")[1]
        .split("What Mutation needs")[0]
        .lower()
    )


def test_the_guide_states_the_four_runtime_facts(capsys):
    out = guide_text(capsys)

    for fact in ("cleanTest", "recognizer scan", "Format=lcov", "*/coverage.info"):
        assert fact in out


def test_the_guide_still_installs_nothing_and_leaves_the_development_config_alone(capsys):
    out = guide_text(capsys)

    assert "Never install anything" in out
    assert "Never change the repository's own development config" in out


def test_the_guide_says_the_activate_line_only_activates(capsys):
    out = guide_text(capsys)

    assert "only activates" in out
    assert "Apply" in out


def test_run_alone_is_exit_two(tmp_path, capsys):
    status, _ = run_cli(["crap", "run", "--repository", str(tmp_path), "--run"], capsys)

    assert status == 2


def test_check_with_run_is_accepted(tmp_path, capsys):
    status, out = run_cli(["crap", "check", "--repository", str(tmp_path), "--run"], capsys)

    assert status == 0
    assert codes(json.loads(out)["gaps"]) == ["no-test-suites"]


def test_a_malformed_tests_list_is_the_config_gap_with_exit_zero(tmp_path, capsys):
    status, out = run_cli(
        [
            "crap",
            "check",
            "--repository",
            str(tmp_path),
            "--settings",
            json.dumps({"tests": "nope"}),
        ],
        capsys,
    )

    assert status == 0
    assert json.loads(out) == {
        "gaps": [{"code": "config", "suite": None, "line": "tests must be a non-empty array"}],
        "notes": [],
    }


def test_the_guide_of_crap_names_the_mandated_tools_and_thresholds_prints_nothing(tmp_path, capsys):
    status, out = run_cli(["crap", "guide"], capsys)

    assert status == 0

    for word in (
        "pytest",
        "coverage",
        "pytest-cov",
        "vitest",
        "jest",
        "llvm-cov",
        "coverlet.collector",
        "gradlew",
        "recognizer sensors check --run",
        "Never install anything without the human's say-so",
    ):
        assert word in out


def test_an_unticked_suite_with_a_missing_tool_gives_no_gap(harness):
    harness.missing("jest")
    (harness.root / "web").mkdir()
    settings = settings_of(
        raw("python", name="unit"),
        raw("typescript", name="web", directory="web", runner="jest"),
    )

    assert check(harness.root, settings, False, ["unit"]) == []
    assert codes(check(harness.root, settings, False, ["web"])) == ["jest-missing"]
    assert codes(check(harness.root, settings, False)) == ["jest-missing"]


def lcov_listing(*paths):
    body = "".join(f"SF:{path}\\nDA:1,1\\nend_of_record\\n" for path in paths)

    return f"mkdir -p coverage && printf '{body}' > coverage/lcov.info"


def scan_of(language, *paths):
    return Scan(
        language=language,
        modules=tuple(ScanModule(id=path, files=(path,)) for path in paths),
        modified=False,
    )


def run_notes(harness, scans, command, **overrides):
    with mock.patch.object(readiness, "read_scans", return_value=scans):
        return check_with_notes(harness.root, run_settings(command, **overrides), True)


PYTHON_THREE = ("a.py", "b.py", "c.py")


def partial(suite, covered, expected, language="Python", noun="files"):
    return {
        "code": "coverage-partial",
        "suite": suite,
        "line": f"suite {suite}: the coverage report covers {covered} of {expected} "
        f"scanned {language} {noun}",
    }


def test_a_report_listing_every_scanned_file_gives_no_note(harness):
    scans = [scan_of("python", *PYTHON_THREE)]

    assert run_notes(harness, scans, lcov_listing(*PYTHON_THREE)) == ([], [])


def test_a_report_listing_two_of_three_files_gives_the_count(harness):
    scans = [scan_of("python", *PYTHON_THREE)]

    gaps, notes = run_notes(harness, scans, lcov_listing("a.py", "b.py"))

    assert gaps == []
    assert notes == [partial("api", 2, 3)]


def test_a_report_listing_one_of_three_files_gives_the_count(harness):
    scans = [scan_of("python", *PYTHON_THREE)]

    gaps, notes = run_notes(harness, scans, lcov_listing("a.py"))

    assert gaps == []
    assert notes == [partial("api", 1, 3)]


def test_an_lcov_report_listing_none_of_the_scanned_files_gives_zero_and_no_gap(harness):
    scans = [scan_of("python", *PYTHON_THREE)]

    gaps, notes = run_notes(harness, scans, lcov_listing("other.py"))

    assert gaps == []
    assert notes == [partial("api", 0, 3)]


def test_a_single_scanned_file_is_counted_in_the_singular(harness):
    gaps, notes = run_notes(harness, [scan_of("python", "a.py")], lcov_listing("other.py"))

    assert gaps == []
    assert notes == [partial("api", 0, 1, noun="file")]


def test_the_count_is_scoped_to_the_suite_directory(harness):
    (harness.root / "api").mkdir()
    scans = [scan_of("python", "api/a.py", "api/b.py", "x.py", "y.py", "z.py")]

    gaps, notes = run_notes(
        harness,
        scans,
        lcov_listing("a.py"),
        directory="api",
    )

    assert gaps == []
    assert notes == [partial("api", 1, 2)]


def test_the_count_is_scoped_to_the_suite_language(harness):
    scans = [
        scan_of("python", *PYTHON_THREE),
        scan_of("typescript", "1.ts", "2.ts", "3.ts", "4.ts", "5.ts"),
    ]

    gaps, notes = run_notes(harness, scans, lcov_listing("a.py"))

    assert gaps == []
    assert notes == [partial("api", 1, 3)]


def test_a_parseable_report_with_no_scan_gives_no_note(harness):
    assert run_notes(harness, [], lcov_listing("a.py")) == ([], [])


def test_only_the_partial_suite_among_two_is_noted(harness):
    (harness.root / "full").mkdir()
    (harness.root / "part").mkdir()
    scans = [scan_of("python", "full/a.py", "part/a.py", "part/b.py")]
    settings = settings_of(
        raw(name="full", directory="full", command=lcov_listing("a.py")),
        raw(name="part", directory="part", command=lcov_listing("a.py")),
    )

    with mock.patch.object(readiness, "read_scans", return_value=scans):
        gaps, notes = check_with_notes(harness.root, settings, True)

    assert gaps == []
    assert notes == [partial("part", 1, 2)]


def test_a_jacoco_report_listing_one_of_two_scanned_files_gives_the_count(harness):
    scans = [scan_of("kotlin", "com/acme/A.kt", "com/acme/B.kt")]

    with mock.patch.object(readiness, "read_scans", return_value=scans):
        gaps, notes = check_with_notes(harness.root, jacoco_run_settings(harness, JACOCO), True)

    assert gaps == []
    assert notes == [partial("app", 1, 2, language="Kotlin")]


def test_a_jacoco_report_matching_nothing_is_the_gap_and_no_note(harness):
    other = scan_of("kotlin", "b/B.kt")

    with mock.patch.object(readiness, "read_scans", return_value=[other]):
        gaps, notes = check_with_notes(harness.root, jacoco_run_settings(harness, JACOCO), True)

    assert codes(gaps) == ["coverage-unmatched"]
    assert notes == []


def test_without_run_there_are_no_notes(harness):
    scans = [scan_of("python", *PYTHON_THREE)]

    with mock.patch.object(readiness, "read_scans", return_value=scans):
        result = check_with_notes(harness.root, run_settings(lcov_listing("a.py")), False)

    assert result == ([], [])


def test_a_suite_with_an_earlier_gap_is_not_run_and_has_no_note(harness):
    harness.missing("pytest")
    scans = [scan_of("python", *PYTHON_THREE)]

    gaps, notes = run_notes(harness, scans, lcov_listing("a.py"))

    assert codes(gaps) == ["pytest-missing"]
    assert notes == []


def test_the_check_line_carries_a_partial_note_under_notes_and_exits_zero(harness, capsys):
    (harness.root / "a.py").write_text("x = 1\n")
    scans = [scan_of("python", "a.py", "b.py")]
    settings = json.dumps({"tests": [raw(command=lcov_listing("a.py"))]})

    with mock.patch.object(readiness, "read_scans", return_value=scans):
        status, out = run_cli(
            ["crap", "check", "--repository", str(harness.root), "--run", "--settings", settings],
            capsys,
        )

    assert status == 0
    assert json.loads(out) == {"gaps": [], "notes": [partial("api", 1, 2)]}


def git_repository(harness):
    root = harness.root
    (root / "a.py").write_text("x = 1\n")
    (root / ".gitignore").write_text("tools/\n")
    (root / "tools").mkdir()
    (root / "tools" / "marker").write_text("here\n")

    for arguments in (
        ["init", "-q"],
        ["add", "a.py", ".gitignore"],
        ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init"],
    ):
        subprocess.run(["git", *arguments], cwd=root, check=True)

    return root


NEEDS_MARKER = f"test -f tools/marker && {WRITES_LCOV}"


def test_the_mutation_check_runs_a_suite_in_a_copy_without_an_uncarried_folder(harness):
    root = git_repository(harness)
    settings = run_settings(NEEDS_MARKER)

    assert check(root, settings, True) == []

    gaps, _ = readiness.mutation_check(root, settings, True)

    assert codes(gaps) == ["coverage-missing"]
    assert gaps[0]["suite"] == "api"
    assert (root / "tools" / "marker").exists()


def test_the_mutation_check_with_the_folder_carried_is_ready(harness):
    root = git_repository(harness)
    settings = {**run_settings(NEEDS_MARKER), "carry": ["tools"]}

    assert readiness.mutation_check(root, settings, True)[0] == []


def test_a_suite_that_cannot_run_in_the_copy_names_the_suite_and_its_output(harness):
    root = git_repository(harness)
    settings = run_settings("echo bad interpreter; exit 126")

    gaps, _ = readiness.mutation_check(root, settings, True)

    assert codes(gaps) == ["coverage-missing"]
    assert gaps[0]["suite"] == "api"
    assert gaps[0]["line"].startswith("suite api:")
    assert "bad interpreter" in gaps[0]["output"]


@pytest.mark.parametrize("passing", [True, False])
def test_the_mutation_check_removes_its_copy(harness, tmp_path, passing):
    root = git_repository(harness)
    seen = tmp_path / "ran-in"
    command = f"pwd -P > {shlex.quote(str(seen))}; " + (WRITES_LCOV if passing else "exit 1")
    destinations = []
    real = readiness.copy_repository

    def recording(repository, destination, carry=(), plan=None):
        destinations.append(destination)

        return real(repository, destination, carry, plan)

    with mock.patch.object(readiness, "copy_repository", recording):
        gaps, _ = readiness.mutation_check(root, run_settings(command), True)

    assert len(destinations) == 1
    assert Path(seen.read_text().strip()) == destinations[0].resolve()
    assert (gaps == []) is passing
    assert not destinations[0].exists()


def test_the_mutation_check_without_run_makes_no_copy(harness, tmp_path):
    root = git_repository(harness)
    marker = tmp_path / "ran"

    with mock.patch.object(readiness, "copy_repository") as copied:
        readiness.mutation_check(root, run_settings(f"touch {shlex.quote(str(marker))}"), False)

    copied.assert_not_called()
    assert not marker.exists()


def test_a_suite_with_an_earlier_gap_is_not_copied_or_run_by_the_mutation_check(harness, tmp_path):
    root = git_repository(harness)
    marker = tmp_path / "ran"
    settings = run_settings(f"touch {shlex.quote(str(marker))}", directory="missing")

    with mock.patch.object(readiness, "copy_repository") as copied:
        gaps, _ = readiness.mutation_check(root, settings, True)

    assert codes(gaps) == ["directory-missing"]
    assert not marker.exists()
    copied.assert_not_called()


def test_the_mutation_check_reports_one_gap_for_each_of_two_suites_when_one_fails(harness):
    root = git_repository(harness)
    settings = settings_of(
        raw(name="good", command=WRITES_LCOV),
        raw(name="bad", command="echo broken; exit 1"),
    )

    gaps, _ = readiness.mutation_check(root, settings, True)

    assert [item["suite"] for item in gaps] == ["bad"]
    assert "good" not in gaps[0]["line"]


def test_the_mutation_check_copy_listing_of_this_repository():
    listing = plan_listing(REPOSITORY, ())[0]

    assert "packages/sensors/pyproject.toml" in listing
    assert not [path for path in listing if path.startswith((".recognizer/cache", ".git/"))]


def test_the_mutation_check_refuses_a_suite_that_exits_non_zero_with_a_parseable_report(harness):
    root = git_repository(harness)
    settings = run_settings(f"{WRITES_LCOV}; echo boom; exit 1")

    gaps, _ = readiness.mutation_check(root, settings, True)

    assert codes(gaps) == ["tests-failed"]
    assert gaps[0]["suite"] == "api"
    assert "fails before any mutation" in gaps[0]["line"]
    assert "boom" in gaps[0]["output"]


def test_the_mutation_check_refuses_a_python_suite_imported_from_outside_the_copy(harness):
    root = git_repository(harness)
    outside = f"SF:a.py\\nDA:1,1\\nend_of_record\\nSF:{root.resolve()}/other.py\\nDA:1,1\\nend_of_record\\n"
    command = f"mkdir -p coverage && printf '{outside}' > coverage/lcov.info"

    gaps, _ = readiness.mutation_check(root, run_settings(command), True)

    assert codes(gaps) == ["coverage-unavailable"]
    assert gaps[0]["suite"] == "api"
    assert "outside its repository copy" in gaps[0]["line"]


def test_the_check_without_a_copy_keeps_a_failing_suite_with_a_report_ready(harness):
    prepared(harness)

    assert check(harness.root, run_settings(f"{WRITES_LCOV}; exit 1"), True) == []
