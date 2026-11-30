import errno
import json
import os
import shutil
import signal
import subprocess
import sys
import time

import pytest
from conftest import (
    FINDINGS_SCHEMA,
    OVERLAY_SCHEMA,
    REPOSITORY,
    SELECTED_FIXTURE,
    STOP_FIXTURE,
    event_lines,
    mutate_repository,
    mutate_settings,
    python_suite,
    suite_settings,
    wait_for_pid,
)
from jsonschema import Draft202012Validator

from recognizer_sensors.cli import main
from recognizer_sensors.mutation import runner, sensor
from recognizer_sensors.mutation.record import resolve_set_list, resolve_site
from recognizer_sensors.mutation.runner import new_work_folder, remove_stale_work_folders
from recognizer_sensors.mutation.warmup import CARRY_HINT
from recognizer_sensors.settings import SettingsError
from recognizer_sensors.shared import repository_copy

SURVIVORS = ".recognizer/cache/mutation/survivors.json"
COVERAGE = "coverage/lcov.info"
OVERLAY = ".recognizer/cache/overlays/mutation.json"


def run_mutate(root, output, settings, *extra):
    findings = output.with_name("findings-" + output.name)
    code = main(
        [
            "mutation",
            "run",
            "--repository",
            str(root),
            "--output",
            str(findings),
            "--settings",
            settings,
            *extra,
        ]
    )
    overlay = root / OVERLAY

    if code == 0 and overlay.exists():
        output.write_text(overlay.read_text())

    return code


def read_resolved(path):
    document = json.loads(path.read_text())
    sets = resolve_set_list(document)

    for entry in document["functions"].values():
        entry["sites"] = [resolve_site(site, sets) for site in entry["sites"]]

    return document


def read(path):
    return json.loads(path.read_text())


def row(overlay, identity):
    values = overlay["values"]

    return [values[name].get(identity) for name in ("killed", "survived", "uncovered", "score")]


def snapshot(root):
    return {
        p.relative_to(root).as_posix(): p.read_bytes()
        for p in sorted(root.rglob("*"))
        if p.is_file()
        and ".git" not in p.relative_to(root).parts
        and ".recognizer/cache/" not in p.relative_to(root).as_posix()
    }


def test_weak_tests_leave_the_table_s_survivors(tmp_path):
    root, commit = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"

    assert run_mutate(root, output, mutate_settings("tests/weak.py")) == 0

    overlay = read(output)

    Draft202012Validator(read(OVERLAY_SCHEMA)).validate(overlay)
    assert overlay["commit"] == commit
    assert overlay["modified"] is False
    assert overlay["producer"]["name"] == "mutation"
    assert row(overlay, "app/rules.py::grade") == [0, 2, 0, 0.0]
    assert row(overlay, "app/rules.py::both") == [0, 1, 0, 0.0]
    assert row(overlay, "app/rules.py::total") == [0, 0, 1, None]

    survivors = read(root / SURVIVORS)

    assert survivors["commit"] == commit
    assert list(survivors["functions"]) == ["app/rules.py::both", "app/rules.py::grade"]
    assert survivors["functions"]["app/rules.py::grade"] == {
        "module": "app/rules.py",
        "name": "grade",
        "file": "app/rules.py",
        "lines": [1, 6],
        "survivors": [
            {"line": 2, "operator": ">=", "replacement": ">"},
            {"line": 4, "operator": ">=", "replacement": ">"},
        ],
        "timeouts": [],
    }
    assert survivors["functions"]["app/rules.py::both"]["survivors"] == [
        {"line": 10, "operator": "and", "replacement": "or"}
    ]


def test_strong_tests_kill_every_covered_mutant(tmp_path):
    root, _ = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"

    assert run_mutate(root, output, mutate_settings("tests/strong.py")) == 0

    overlay = read(output)

    assert row(overlay, "app/rules.py::grade") == [2, 0, 0, 1.0]
    assert row(overlay, "app/rules.py::both") == [1, 0, 0, 1.0]
    assert row(overlay, "app/rules.py::total") == [0, 0, 1, None]
    assert read(root / SURVIVORS)["functions"] == {}


def test_a_hung_mutant_times_out_and_is_killed(tmp_path):
    root, _ = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"
    started = time.monotonic()

    assert run_mutate(root, output, mutate_settings("tests/slow_on_mutant.py")) == 0

    overlay = read(output)

    assert time.monotonic() - started < 30
    assert row(overlay, "app/rules.py::grade") == [1, 1, 0, 0.5]
    assert row(overlay, "app/rules.py::both") == [0, 1, 0, 0.0]
    assert row(overlay, "app/rules.py::total") == [0, 0, 1, None]


def test_the_output_does_not_depend_on_max_workers(tmp_path):
    root, _ = mutate_repository(tmp_path)
    first, second = tmp_path / "one.json", tmp_path / "four.json"

    assert (
        run_mutate(root, first, mutate_settings("tests/weak.py", max_workers=1, incremental=False))
        == 0
    )

    one_survivors = (root / SURVIVORS).read_bytes()

    assert (
        run_mutate(root, second, mutate_settings("tests/weak.py", max_workers=4, incremental=False))
        == 0
    )
    assert first.read_bytes() == second.read_bytes()
    assert one_survivors == (root / SURVIVORS).read_bytes()


@pytest.mark.usefixtures("unprimed")
@pytest.mark.parametrize(("workers", "overlapped"), [(1, False), (2, True)])
def test_max_workers_mutants_run_at_once(tmp_path, monkeypatch, workers, overlapped):
    root, _ = mutate_repository(tmp_path)
    rendezvous = tmp_path / "rendezvous"
    rendezvous.mkdir()
    monkeypatch.setenv("RENDEZVOUS_DIR", str(rendezvous))

    assert (
        run_mutate(
            root,
            tmp_path / "overlay.json",
            mutate_settings("tests/rendezvous.py", max_workers=workers),
        )
        == 0
    )
    assert (rendezvous / "overlapped").exists() is overlapped


def test_the_real_tree_is_unchanged_and_no_copy_is_left(tmp_path):
    root, _ = mutate_repository(tmp_path)
    before = snapshot(root)

    assert run_mutate(root, tmp_path / "overlay.json", mutate_settings("tests/weak.py")) == 0
    assert snapshot(root) == before
    assert not (root / ".recognizer" / "cache" / "mutation" / "work").exists()


def stale_folder(work, name, pid):
    folder = work.parent / name
    folder.mkdir()
    (folder / "copy.txt").write_text("x")

    if pid is not None:
        (folder / "pid").write_text(str(pid))

    return folder


def dead_pid():
    import subprocess

    process = subprocess.Popen(["true"])
    process.wait()

    return process.pid


def test_a_work_folder_whose_process_is_dead_is_removed(tmp_path):
    work = new_work_folder(tmp_path)
    stale = stale_folder(work, "dead", dead_pid())

    remove_stale_work_folders(work)

    assert not stale.exists()
    assert work.exists()


def test_a_work_folder_whose_process_is_alive_is_kept(tmp_path):
    work = new_work_folder(tmp_path)
    live = stale_folder(work, "live", os.getpid())

    remove_stale_work_folders(work)

    assert live.exists()


def test_an_old_work_folder_without_a_pid_file_is_removed(tmp_path):
    work = new_work_folder(tmp_path)
    stale = stale_folder(work, "nopid", None)
    old = time.time() - 120
    os.utime(stale, (old, old))

    remove_stale_work_folders(work)

    assert not stale.exists()


def test_a_fresh_work_folder_without_a_pid_file_is_kept(tmp_path):
    work = new_work_folder(tmp_path)
    fresh = stale_folder(work, "nopid", None)

    remove_stale_work_folders(work)

    assert fresh.exists()


def test_a_run_removes_the_folders_a_killed_run_left(tmp_path):
    root, _ = mutate_repository(tmp_path)
    work = new_work_folder(root)
    stale = stale_folder(work, "dead", dead_pid())
    live = work.parent / "keep-parent"
    live.mkdir()
    (live / "pid").write_text(str(os.getpid()))

    assert run_mutate(root, tmp_path / "overlay.json", mutate_settings("tests/weak.py")) == 0
    assert not stale.exists()
    assert live.exists()


@pytest.mark.usefixtures("unprimed")
@pytest.mark.parametrize(
    "command", [["python3", "-c", "raise SystemExit(1)"], ["/no/such/program"]]
)
def test_a_failing_or_unstartable_baseline_is_exit_two_and_writes_nothing(
    tmp_path, capsys, command
):
    root, _ = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"
    settings = suite_settings(command)

    assert run_mutate(root, output, settings) == 2
    last = capsys.readouterr().err.strip().splitlines()[-1]

    assert last.startswith("the sample suite fails before any mutation") or last == (
        "/no/such/program is not installed"
    )
    assert not output.exists()
    assert not (root / SURVIVORS).exists()
    assert not (root / ".recognizer" / "cache" / "mutation" / "work").exists()


@pytest.mark.usefixtures("unprimed")
def test_a_failing_baseline_names_the_failing_tests_in_both_stderr_lines(tmp_path, capsys):
    root, _ = mutate_repository(tmp_path)
    script = (
        "import sys; print('FAILED tests/test_a.py::test_x - assert 1 == 2');"
        "print('=== 1 failed, 4 passed in 0.31s ==='); sys.exit(2)"
    )
    settings = suite_settings(["python3", "-c", script])

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 2
    lines = [line for line in capsys.readouterr().err.splitlines() if line != CARRY_HINT]
    diagnosis = event_lines("\n".join(lines))[-1]
    plain = [line for line in lines if not line.startswith("recognizer-event ")]

    assert diagnosis["event"] == "diagnosis"
    assert diagnosis["code"] == "tests-failed"
    assert plain == ["the sample suite fails before any mutation: tests/test_a.py::test_x"]
    assert diagnosis["text"] == plain[0]
    assert not any(line.startswith("recognizer-reason ") for line in lines)


@pytest.mark.usefixtures("unprimed")
def test_the_baseline_failure_is_one_sentence_and_the_tail_goes_to_the_log(tmp_path, capsys):
    root, _ = mutate_repository(tmp_path)
    script = "import sys; print('\\n'.join(str(i) for i in range(40))); sys.exit(3)"
    settings = suite_settings(["python3", "-c", script])

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 2
    assert (
        capsys.readouterr().err.splitlines()[-1] == "the sample suite fails before any mutation: 39"
    )

    log = (root / ".recognizer" / "cache" / "mutation" / "baseline.log").read_text()

    assert "39" in log
    assert "\n19\n" not in log


def test_a_missing_coverage_file_is_exit_two_with_one_sentence(tmp_path, capsys):
    root, _ = mutate_repository(tmp_path)
    (root / "coverage" / "lcov.info").unlink()
    output = tmp_path / "overlay.json"
    settings = json.dumps({"tests": [python_suite("tests/weak.py", command="true #")]})

    assert run_mutate(root, output, settings) == 2
    assert capsys.readouterr().err.splitlines()[-1] == (
        "coverage unavailable: the sample suite left no coverage report at "
        f"{COVERAGE}; see .recognizer/cache/coverage/last-run.log"
    )
    assert not output.exists()
    assert not (root / SURVIVORS).exists()


def test_an_uncovered_line_is_never_run(tmp_path):
    root, _ = mutate_repository(tmp_path)
    (root / "coverage" / "lcov.info").write_text(
        "SF:app/rules.py\nDA:1,1\nDA:2,1\nDA:3,1\nDA:4,0\nDA:5,0\nDA:6,0\nDA:9,1\nDA:10,1\nend_of_record\n"
    )
    output = tmp_path / "overlay.json"

    assert run_mutate(root, output, mutate_settings("tests/weak.py")) == 0
    assert row(read(output), "app/rules.py::grade") == [0, 1, 1, 0.0]


@pytest.mark.parametrize(
    "raw",
    [
        {"tests": []},
        {"tests": "pytest"},
        {"timeout_factor": 0},
        {"timeout_factor": -1},
        {"timeout_factor": "10"},
        {"max_workers": 0},
        {"max_workers": "2"},
        {"max_workers": 1.5},
        {"crap" + "_overlay": "../crap.json"},
        {"survivors": ""},
        {"nope": 1},
    ],
)
def test_bad_settings_are_rejected(raw):
    with pytest.raises(SettingsError):
        sensor.parse_settings(raw)


def test_bad_settings_exit_two_through_the_cli(tmp_path):
    root, _ = mutate_repository(tmp_path)

    assert run_mutate(root, tmp_path / "overlay.json", json.dumps({"crap" + "_overlay": "x"})) == 2


def test_settings_defaults():
    settings = sensor.parse_settings({})

    assert settings == {
        "suites": None,
        "timeout_factor": 10.0,
        "max_workers": None,
        "overlay": OVERLAY,
        "survivors": ".recognizer/cache/mutation/survivors.json",
        "record": ".recognizer/cache/mutation/record.json",
        "incremental": True,
        "max_minutes": None,
    }


def test_the_timeout_has_a_two_second_floor():
    assert sensor.timeout_for(0.05, 10) == 2.0
    assert sensor.timeout_for(1.0, 10) == 10.0


def test_a_dirty_tree_is_recorded_as_modified(tmp_path):
    root, _ = mutate_repository(tmp_path)
    (root / "app" / "rules.py").write_text((root / "app" / "rules.py").read_text() + "\n")
    output = tmp_path / "overlay.json"

    run_mutate(root, output, mutate_settings("tests/weak.py"))

    assert read(output)["modified"] is True


def covered_target(start_line, end_line):
    return sensor.Target("id", "module", "f.py", "f", start_line, end_line)


def site_at(line, start_byte=0, end_byte=1):
    return sensor.Site(line, 0, start_byte, end_byte, "==", "!=")


def test_a_site_on_a_continuation_line_takes_the_preceding_instrumented_line():
    target = covered_target(10, 20)

    assert sensor.site_is_covered(site_at(13), target, {11: 4, 15: 0}) is True
    assert sensor.site_is_covered(site_at(16), target, {11: 4, 15: 0}) is False


def test_a_site_before_any_instrumented_line_in_its_function_is_uncovered():
    target = covered_target(10, 20)

    assert sensor.site_is_covered(site_at(11), target, {5: 3, 14: 3}) is False
    assert sensor.site_is_covered(site_at(11), target, {}) is False


def test_a_site_in_a_nested_unit_function_belongs_to_the_nested_function():
    sites = [site_at(3, 30, 32), site_at(8, 80, 82)]
    spans = [(0, 200), (50, 120)]

    owned = sensor.innermost(sites, spans)

    assert owned == {0: [sites[0]], 1: [sites[1]]}


RECORD = ".recognizer/cache/mutation/record.json"

COUNTING_SCRIPT = """
import os, runpy, sys
with open(os.environ["RUN_LOG"], "a") as log:
    log.write("run\\n")
runpy.run_path(os.path.join(os.getcwd(), "tests", sys.argv[1]), run_name="__main__")
"""


@pytest.fixture
def counting(tmp_path, monkeypatch):
    script = tmp_path / "counting.py"
    script.write_text(COUNTING_SCRIPT)
    log = tmp_path / "runs.log"
    monkeypatch.setenv("RUN_LOG", str(log))

    def settings(test="strong.py", **extra):
        return suite_settings([sys.executable, str(script), test], **extra)

    def runs():
        return len(log.read_text().splitlines()) if log.exists() else 0

    return settings, runs


def summary(capsys):
    lines = [
        line
        for line in capsys.readouterr().err.splitlines()
        if line.startswith("recognizer-sense-mutation: ") and "functions reused" in line
    ]

    assert len(lines) == 1

    return lines[0].removeprefix("recognizer-sense-mutation: ")


def git(root, *args):
    env = {
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.com",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.com",
        "PATH": os.environ["PATH"],
    }
    subprocess.run(["git", "-C", str(root), *args], check=True, env=env, capture_output=True)


def first_run(tmp_path, counting, capsys):
    settings, runs = counting
    root, commit = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert summary(capsys) == (
        "0 of 3 functions reused, 2 mutated, 0 skipped (uncovered-by-budget)"
    )

    return root, commit, output, runs()


def test_an_unchanged_rerun_reuses_every_function_and_runs_no_test_command(
    tmp_path, counting, capsys
):
    settings, runs = counting
    root, _, output, after_first = first_run(tmp_path, counting, capsys)
    first_overlay = read(output)
    record = read(root / RECORD)

    assert record["record_version"] == 3
    assert record["skipped"] == []
    assert record["functions"]["app/rules.py::grade"]["verdicts"] == ["killed", "killed"]
    assert record["functions"]["app/rules.py::total"]["verdicts"] == [None]

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert summary(capsys) == (
        "3 of 3 functions reused, 0 mutated, 0 skipped (uncovered-by-budget)"
    )
    assert runs() == after_first
    assert read(output)["values"] == first_overlay["values"]
    assert read(root / RECORD)["functions"] == record["functions"]

    survivors = read(root / SURVIVORS)

    assert survivors["reused"] == len(first_overlay["values"]["killed"])
    assert survivors["complete"] is True
    assert survivors["skipped"] == []


@pytest.mark.usefixtures("unprimed")
def test_a_changed_body_re_mutates_only_that_function(tmp_path, counting, capsys):
    settings, runs = counting
    root, _, output, after_first = first_run(tmp_path, counting, capsys)
    rules = root / "app" / "rules.py"
    rules.write_text(rules.read_text().replace("return a and b", "return b and a"))

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert summary(capsys) == (
        "2 of 3 functions reused, 1 mutated, 0 skipped (uncovered-by-budget)"
    )
    assert runs() == after_first + 2


@pytest.mark.parametrize(
    "damage",
    [
        lambda path: path.write_text("not json"),
        lambda path: path.write_text(json.dumps({**read(path), "record_version": 4})),
        lambda path: path.write_text(json.dumps({**read(path), "commit": 7})),
        lambda path: path.unlink(),
    ],
    ids=["corrupt", "other-version", "no-commit", "missing"],
)
def test_an_unusable_record_means_a_full_run(tmp_path, counting, capsys, damage):
    settings, runs = counting
    root, _, output, after_first = first_run(tmp_path, counting, capsys)
    damage(root / RECORD)

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert summary(capsys).startswith("0 of 3 functions reused")
    assert runs() == after_first * 2


def test_a_changed_command_argument_means_a_full_run(tmp_path, counting, capsys):
    settings, runs = counting
    root, _, output, after_first = first_run(tmp_path, counting, capsys)

    assert run_mutate(root, output, settings("weak.py", max_workers=1)) == 0
    assert summary(capsys).startswith("0 of 3 functions reused")


def test_incremental_false_ignores_the_record_and_prints_no_stale_line(tmp_path, counting, capsys):
    settings, runs = counting
    root, _, output, after_first = first_run(tmp_path, counting, capsys)

    assert run_mutate(root, output, settings(max_workers=1, incremental=False)) == 0

    err = capsys.readouterr().err

    assert "0 of 3 functions reused" in err
    assert "test files changed" not in err
    assert runs() == after_first * 2
    assert read(root / RECORD)["functions"]


def test_a_changed_covered_site_set_re_mutates_that_function(tmp_path, counting, capsys):
    settings, _ = counting
    root, _, output, _ = first_run(tmp_path, counting, capsys)
    (root / "coverage" / "lcov.info").write_text(
        "SF:app/rules.py\nDA:1,1\nDA:2,1\nDA:3,1\nDA:4,0\nDA:5,0\nDA:6,0\nDA:9,1\nDA:10,1\nDA:13,0\nDA:14,0\nend_of_record\n"
    )

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert summary(capsys) == (
        "3 of 3 functions reused, 0 mutated, 0 skipped (uncovered-by-budget)"
    )
    assert row(read(output), "app/rules.py::grade") == [1, 0, 1, 1.0]


def test_a_function_that_only_moved_keeps_its_verdicts_and_reports_new_lines(
    tmp_path, counting, capsys
):
    settings, runs = counting
    root, _, output, after_first = first_run(tmp_path, counting, capsys)
    rules = root / "app" / "rules.py"
    rules.write_text("\n\n" + rules.read_text())
    lcov = root / "coverage" / "lcov.info"
    shifted = [
        f"DA:{int(line[3:].split(',')[0]) + 2},{line.split(',')[1]}"
        if line.startswith("DA:")
        else line
        for line in lcov.read_text().splitlines()
    ]
    lcov.write_text("\n".join(shifted) + "\n")

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert summary(capsys).startswith("3 of 3 functions reused")
    assert runs() == after_first
    assert read(root / SURVIVORS)["complete"] is True


def test_a_mixed_run_reports_the_sum(tmp_path, counting, capsys):
    settings, _ = counting
    root, _, output, _ = first_run(tmp_path, counting, capsys)
    rules = root / "app" / "rules.py"
    rules.write_text(rules.read_text().replace("return a and b", "return b and a"))
    before = read(output)["values"]

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert read(output)["values"] == before


def edit_test(root):
    path = root / "tests" / "strong.py"
    path.write_text(path.read_text() + "\n")


def add_untracked_test(root):
    (root / "tests" / "extra.py").write_text("x = 1\n")


def delete_test(root):
    (root / "tests" / "weak.py").unlink()


def edit_conftest(root):
    (root / "conftest.py").write_text("x = 1\n")


@pytest.mark.parametrize(
    ("change", "reused", "mutated"),
    [
        (edit_test, 0, 2),
        (add_untracked_test, 0, 2),
        (delete_test, 0, 2),
        (edit_conftest, 1, 2),
    ],
    ids=["edited", "untracked", "deleted", "conftest"],
)
def test_a_changed_test_file_forces_a_full_run(tmp_path, counting, capsys, change, reused, mutated):
    settings, runs = counting
    root, commit, output, after_first = first_run(tmp_path, counting, capsys)
    change(root)

    assert run_mutate(root, output, settings(max_workers=1)) == 0

    err = capsys.readouterr().err

    assert "test files changed" not in err
    assert f"{reused} of 3 functions reused, {mutated} mutated" in err
    assert runs() > after_first
    assert read(root / RECORD)["commit"] == commit


def test_a_committed_test_change_triggers_the_full_run(tmp_path, counting, capsys):
    settings, _ = counting
    root, commit, output, _ = first_run(tmp_path, counting, capsys)
    edit_test(root)
    git(root, "add", "tests/strong.py")
    git(root, "commit", "-q", "-m", "edit")

    assert run_mutate(root, output, settings(max_workers=1), "--commit", commit) == 0

    err = capsys.readouterr().err

    assert "test files changed since" not in err
    assert "0 of 3 functions reused" in err


def test_a_record_whose_commit_is_unknown_is_still_reused(tmp_path, counting, capsys):
    settings, runs = counting
    root, _, output, after_first = first_run(tmp_path, counting, capsys)
    record = read(root / RECORD)
    record["commit"] = "0" * 40
    (root / RECORD).write_text(json.dumps(record))

    assert run_mutate(root, output, settings(max_workers=1)) == 0

    err = capsys.readouterr().err

    assert "cannot compare" not in err
    assert "3 of 3 functions reused" in err
    assert runs() == after_first


def test_a_non_test_edit_does_not_trigger_the_stale_check(tmp_path, counting, capsys):
    settings, _ = counting
    root, _, output, _ = first_run(tmp_path, counting, capsys)
    (root / "notes.txt").write_text("x\n")

    assert run_mutate(root, output, settings(max_workers=1)) == 0

    err = capsys.readouterr().err

    assert "test files changed" not in err
    assert "3 of 3 functions reused" in err


class Ticker:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def run_three(budget_minutes):
    ticker = Ticker()

    def run_item(item):
        ticker.now += 4 * 60

        return [item]

    results = runner.run_functions(["f1", "f2", "f3"], run_item, 1, budget_minutes * 60, ticker)

    return [r is not None for r in results]


@pytest.mark.parametrize(
    ("budget", "ran"),
    [(10, [True, True, True]), (8, [True, True, False]), (6, [True, True, False])],
)
def test_the_budget_worked_examples(budget, ran):
    assert run_three(budget) == ran


def plan(index):
    return (["true"], 1.0)


def test_a_function_whose_deadline_passes_between_mutants_returns_none(tmp_path, monkeypatch):
    ticker = Ticker()
    ran = []

    def fake_run_mutant(repository, work, number, mutant, command, timeout, *rest, **extra):
        ran.append(mutant)
        ticker.now += 60

        return runner.MutantResult("killed")

    monkeypatch.setattr(runner, "run_mutant", fake_run_mutant)

    assert (
        runner.run_function(
            tmp_path, tmp_path, ["a", "b", "c"], plan, None, deadline=90.0, clock=ticker
        )
        is None
    )
    assert ran == ["a", "b"]


def test_a_function_whose_deadline_passes_while_planning_runs_no_mutant(tmp_path, monkeypatch):
    ticker = Ticker()
    ran = []

    def slow_plan(index):
        ticker.now += 100

        return (["true"], 1.0)

    monkeypatch.setattr(runner, "run_mutant", lambda *args, **extra: ran.append(args))

    assert (
        runner.run_function(
            tmp_path, tmp_path, ["a", "b"], slow_plan, None, deadline=90.0, clock=ticker
        )
        is None
    )
    assert ran == []


def test_a_function_finishes_when_the_deadline_is_never_reached(tmp_path, monkeypatch):
    ticker = Ticker()
    monkeypatch.setattr(runner, "run_mutant", lambda *args, **extra: runner.MutantResult("killed"))

    results = runner.run_function(
        tmp_path, tmp_path, ["a", "b"], plan, None, deadline=90.0, clock=ticker
    )

    assert [r.verdict for r in results] == ["killed", "killed"]


def test_a_budget_that_passes_mid_function_lists_it_uncovered_by_budget(
    tmp_path, counting, capsys, monkeypatch
):
    settings, _ = counting
    root, _ = mutate_repository(tmp_path)
    ticker = Ticker()
    monkeypatch.setattr(sensor, "CLOCK", ticker)
    real = runner.run_mutant

    def slow(*args, **extra):
        ticker.now += 120

        return real(*args, **extra)

    monkeypatch.setattr(runner, "run_mutant", slow)

    assert run_mutate(root, tmp_path / "overlay.json", settings(max_workers=1, max_minutes=1)) == 0
    assert "uncovered-by-budget" in summary(capsys)
    assert read(root / SURVIVORS)["skipped"]


def test_no_deadline_runs_every_function():
    assert runner.run_functions(["a", "b"], lambda i: [i], 1, None, Ticker()) == [["a"], ["b"]]


def test_a_budgeted_run_skips_what_it_could_not_start_and_the_next_run_resumes(
    tmp_path, counting, capsys, monkeypatch
):
    settings, _ = counting
    root, commit = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"
    ticker = Ticker()
    real = runner.run_function
    started = []

    def stepping(*args, **extra):
        started.append(1)
        result = real(*args, **extra)

        if len(started) == 1:
            ticker.now = 1000.0

        return result

    monkeypatch.setattr(sensor, "CLOCK", ticker)
    monkeypatch.setattr(sensor, "run_function", stepping)

    assert run_mutate(root, output, settings(max_workers=1, max_minutes=1)) == 0
    assert summary(capsys) == (
        "0 of 3 functions reused, 1 mutated, 1 skipped (uncovered-by-budget)"
    )

    budgeted = read(tmp_path / "findings-overlay.json")

    assert budgeted["partial"] == {"measured": 2, "total": 3}
    assert "stopped" not in budgeted

    overlay = read(output)

    for name in ("killed", "survived", "uncovered", "score"):
        assert "app/rules.py::grade" not in overlay["values"][name]

    assert row(overlay, "app/rules.py::both") == [1, 0, 0, 1.0]

    survivors = read(root / SURVIVORS)

    assert survivors["complete"] is False
    assert survivors["skipped"] == [
        {"identity": "app/rules.py::grade", "reason": "uncovered-by-budget"}
    ]
    assert read(root / RECORD)["skipped"] == ["app/rules.py::grade"]
    assert "app/rules.py::grade" not in read(root / RECORD)["functions"]

    monkeypatch.setattr(sensor, "CLOCK", time.monotonic)

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert summary(capsys) == (
        "2 of 3 functions reused, 1 mutated, 0 skipped (uncovered-by-budget)"
    )
    assert row(read(output), "app/rules.py::grade") == [2, 0, 0, 1.0]
    assert read(root / SURVIVORS)["complete"] is True
    assert read(root / RECORD)["skipped"] == []


def test_skipped_functions_are_queued_first():
    pending = [
        sensor.Target("a", "m", "f", "a", 1, 2),
        sensor.Target("b", "m", "f", "b", 1, 2),
        sensor.Target("c", "m", "f", "c", 1, 2),
    ]

    assert [t.identity for t in sensor.queue_order(pending, ["c"])] == ["c", "a", "b"]


def test_a_timed_out_mutant_is_a_kill_named_in_timeouts_and_not_a_survivor(tmp_path):
    root, _ = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"

    assert run_mutate(root, output, mutate_settings("tests/slow_on_mutant.py")) == 0

    survivors = read(root / SURVIVORS)
    grade = survivors["functions"]["app/rules.py::grade"]

    assert grade["timeouts"] == [{"line": 2, "operator": ">=", "replacement": ">"}]
    assert len(grade["survivors"]) == 1
    assert row(read(output), "app/rules.py::grade") == [1, 1, 0, 0.5]
    assert read(root / RECORD)["functions"]["app/rules.py::grade"]["verdicts"] == [
        "timeout",
        "survived",
    ]


@pytest.mark.parametrize("bad", [0, -1, True, "5"])
def test_a_bad_max_minutes_is_rejected(bad):
    with pytest.raises(SettingsError):
        sensor.parse_settings({"max_minutes": bad})


@pytest.mark.parametrize("bad", [1, "yes", None])
def test_a_non_boolean_incremental_is_rejected(bad):
    with pytest.raises(SettingsError):
        sensor.parse_settings({"incremental": bad})


def test_the_new_settings_are_accepted():
    settings = sensor.parse_settings({"max_minutes": 2, "incremental": False, "record": "r/x.json"})

    assert settings["max_minutes"] == 2.0
    assert settings["incremental"] is False
    assert settings["record"] == "r/x.json"


def findings_of(root, tmp_path, script):
    output = tmp_path / "findings.json"

    assert (
        main(
            [
                "mutation",
                "run",
                "--repository",
                str(root),
                "--output",
                str(output),
                "--settings",
                mutate_settings(script),
            ]
        )
        == 0
    )

    return read(output)


def test_the_weak_run_yields_one_warning_per_function_with_a_survivor(tmp_path):
    root, commit = mutate_repository(tmp_path)

    document = findings_of(root, tmp_path, "tests/weak.py")

    Draft202012Validator(read(FINDINGS_SCHEMA)).validate(document)
    assert document["commit"] == commit
    assert document["sensor"]["name"] == "mutation"
    assert [(f["id"], f["summary"]) for f in document["findings"]] == [
        (
            "mutation:app/rules.py::both",
            "both in app/rules.py has 1 surviving mutation: line 10 and to or",
        ),
        (
            "mutation:app/rules.py::grade",
            "grade in app/rules.py has 2 surviving mutations: line 2 >= to >, line 4 >= to >",
        ),
    ]

    finding = document["findings"][1]

    assert finding["kind"] == "mutation"
    assert finding["severity"] == "warning"
    assert finding["principle"] == "mutation-testing"
    assert (
        finding["citation"]
        == json.loads((REPOSITORY / "fixtures" / "sensors" / "principles.json").read_text())[2][
            "citation"
        ]
    )
    assert finding["fix_pattern"] == "strengthen-tests"
    assert finding["evidence"]["modules"] == ["app/rules.py"]
    assert finding["evidence"]["members"] == [
        {"module": "app/rules.py", "name": "grade", "file": "app/rules.py", "lines": [1, 6]}
    ]
    assert finding["evidence"]["measures"] == {
        "killed": 0,
        "survived": 2,
        "uncovered": 0,
        "score": 0.0,
    }


def test_the_strong_run_yields_no_findings(tmp_path):
    root, _ = mutate_repository(tmp_path)

    assert findings_of(root, tmp_path, "tests/strong.py")["findings"] == []


def test_a_removed_not_reads_as_removed():
    assert (
        sensor.describe({"line": 3, "operator": "not", "replacement": ""}) == "line 3 not removed"
    )


def test_one_run_writes_the_survivors_the_record_the_overlay_and_the_findings(tmp_path):
    root, _ = mutate_repository(tmp_path)

    findings_of(root, tmp_path, "tests/weak.py")

    assert (root / SURVIVORS).is_file()
    assert (root / RECORD).is_file()
    assert (root / OVERLAY).is_file()


def test_a_run_removes_the_retired_mutate_overlay(tmp_path):
    root, _ = mutate_repository(tmp_path)
    retired = root / ".recognizer" / "cache" / "overlays" / "mutate.json"
    retired.parent.mkdir(parents=True, exist_ok=True)
    retired.write_text("{}")

    findings_of(root, tmp_path, "tests/weak.py")

    assert not retired.exists()


@pytest.mark.usefixtures("unprimed")
def test_a_failing_run_leaves_a_prior_overlay_alone(tmp_path):
    root, _ = mutate_repository(tmp_path)
    findings_of(root, tmp_path, "tests/weak.py")
    before = (root / OVERLAY).read_bytes()
    settings = suite_settings(["python3", "-c", "raise SystemExit(1)"], incremental=False)

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 2
    assert (root / OVERLAY).read_bytes() == before


def test_the_metrics_match_the_manifest():
    from recognizer_sensors.manifest import build

    declared = [
        {k: metric[k] for k in ("name", "type", "granularity", "bad")}
        for metric in build("mutation")["metrics"]
    ]

    assert sensor.METRICS == declared


@pytest.mark.usefixtures("unprimed")
def test_each_language_runs_its_selected_command_and_the_suites_own_whole_command(
    tmp_path, monkeypatch
):
    root, _ = mutate_repository(tmp_path)
    (root / "app" / "view.ts").write_text("export function big(a: number) { return a >= 1; }\n")
    git(root, "add", "app/view.ts")
    git(root, "commit", "-q", "-m", "ts")
    (root / ".recognizer/cache/scan.typescript.json").write_text(
        json.dumps(
            {
                "files": [{"path": "app/view.ts", "hash": "0" * 64}],
                "modules": [{"id": "app/view.ts"}],
                "modified": False,
            }
        )
    )
    (root / "coverage" / "lcov.info").write_text(
        (root / "coverage" / "lcov.info").read_text() + "SF:app/view.ts\nDA:1,1\nend_of_record\n"
    )
    seen = []
    real = runner.run_test_command

    def spy(command, cwd, timeout, suite=None, extra=None):
        seen.append(command)

        return real([sys.executable, "tests/weak.py"], cwd, timeout, suite=suite)

    monkeypatch.setattr(sensor, "run_test_command", spy)
    web = {
        "name": "web",
        "language": "typescript",
        "directory": ".",
        "runner": "vitest",
        "command": "touch coverage/lcov.info",
        "coverage": {"path": "coverage/lcov.info", "format": "lcov"},
    }
    settings = json.dumps(
        {
            "tests": [python_suite("tests/weak.py"), web],
            "incremental": False,
            "max_workers": 1,
        }
    )

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 0
    assert ["npx", "--no", "--", "vitest", "related", "app/view.ts", "--run"] in seen
    assert python_suite("tests/weak.py")["command"] in seen
    assert "pytest -rfE" not in seen


@pytest.mark.parametrize(
    ("module_id", "expected"),
    [
        ("shop/test_place.py", True),
        ("shop/place_test.py", True),
        ("shop/conftest.py", True),
        ("api/src/place.spec.ts", True),
        ("app/src/main/kotlin/shop/FooTest.kt", True),
        ("tests/helper.py", True),
        ("shop/place.py", False),
        ("api/src/contest.ts", False),
    ],
)
def test_is_test_file_follows_the_shared_convention(module_id, expected):
    from recognizer_sensors.shared.test_files import is_test_file

    assert is_test_file(module_id) is expected


SLEEP_WHEN_STOPPING = """
import os, sys, time

where, pid_file = sys.argv[1], sys.argv[2]
here = os.getcwd()
hang = "baseline" in here if where == "baseline" else "/work/" in here and "baseline" not in here

if hang:
    temporary = f"{pid_file}.{os.getpid()}.tmp"

    with open(temporary, "w") as handle:
        handle.write(str(os.getpid()))

    os.replace(temporary, pid_file)

    time.sleep(60)
"""


def start_sensor(root, tmp_path, settings, env=None):
    return subprocess.Popen(
        [
            sys.executable,
            "-m",
            "recognizer_sensors",
            "mutation",
            "run",
            "--repository",
            str(root),
            "--output",
            str(tmp_path / "findings.json"),
            "--settings",
            settings,
        ],
        process_group=0,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def stop_the_sensor_while_hung(tmp_path, where):
    root, _ = mutate_repository(tmp_path)
    pid_file = tmp_path / "pid.txt"
    script = tmp_path / "hang.py"
    script.write_text(SLEEP_WHEN_STOPPING)
    settings = suite_settings(
        [sys.executable, str(script), where, str(pid_file)],
        timeout_factor=100,
        max_workers=3,
    )
    process = start_sensor(root, tmp_path, settings)
    deadline = time.monotonic() + 30

    pid = wait_for_pid(pid_file, deadline)
    os.killpg(process.pid, signal.SIGTERM)
    status = process.wait(timeout=60)
    deadline = time.monotonic() + 10

    while time.monotonic() < deadline:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            break

        time.sleep(0.05)

    return root, pid, status


@pytest.mark.parametrize("where", ["mutant"])
def test_sigterm_to_the_sensors_group_ends_the_hung_test_process_and_removes_the_work_folder(
    tmp_path, where
):
    root, pid, status = stop_the_sensor_while_hung(tmp_path, where)

    with pytest.raises(ProcessLookupError):
        os.kill(pid, 0)

    assert status == 143
    assert not (root / ".recognizer" / "cache" / "mutation" / "work").exists()

    findings = read(tmp_path / "findings.json")

    assert findings["stopped"] == {"measured": 1, "total": 3}
    assert findings["findings"] == []
    assert read(root / RECORD)["skipped"] == ["app/rules.py::both", "app/rules.py::grade"]
    assert set(read(root / RECORD)["functions"]) == {"app/rules.py::total"}


def test_sigterm_to_the_sensors_group_ends_the_hung_selected_baseline_and_removes_the_work_folder(
    tmp_path,
):
    pytest.importorskip("pytest_cov")
    root, _ = mutate_repository(tmp_path, SELECTED_FIXTURE)
    pid_file = tmp_path / "pid.txt"
    suite = {
        "name": "sample",
        "language": "python",
        "directory": ".",
        "activate": f'pytest() {{ {sys.executable} -m pytest -p no:cacheprovider "$@"; }}',
        "command": (
            f"{sys.executable} -m pytest -q -p no:cacheprovider --cov=app"
            " --cov-report=lcov:coverage/lcov.info"
        ),
        "coverage": {"path": "coverage/lcov.info", "format": "lcov"},
    }
    settings = json.dumps({"tests": [suite], "timeout_factor": 100, "max_workers": 1})
    env = {**os.environ, "HANG_PID_FILE": str(pid_file), "SHELL": "/bin/sh"}
    process = start_sensor(root, tmp_path, settings, env)
    deadline = time.monotonic() + 120

    pid = wait_for_pid(pid_file, deadline)
    os.killpg(process.pid, signal.SIGTERM)
    status = process.wait(timeout=60)
    deadline = time.monotonic() + 10

    while time.monotonic() < deadline:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            break

        time.sleep(0.05)

    with pytest.raises(ProcessLookupError):
        os.kill(pid, 0)

    assert status == 143
    assert not (root / ".recognizer" / "cache" / "mutation" / "work").exists()

    findings = read(tmp_path / "findings.json")

    assert findings["stopped"] == {"measured": 0, "total": 2}
    assert findings["findings"] == []
    assert read(root / RECORD)["skipped"] == ["app/rules.py::alpha", "app/rules.py::beta"]
    assert read(root / RECORD)["functions"] == {}


def test_sigterm_during_the_coverage_pass_writes_a_stopped_document_with_nothing_measured(tmp_path):
    root, _ = mutate_repository(tmp_path)
    marker = tmp_path / "hung.txt"
    fake = tmp_path / "bin"
    fake.mkdir()
    runner_stub = fake / "hangtool"
    runner_stub.write_text(f"#!/bin/sh\necho hung > {marker}\nexec sleep 60\n")
    runner_stub.chmod(0o755)
    env = {**os.environ, "PATH": f"{fake}{os.pathsep}{os.environ['PATH']}", "SHELL": "/bin/sh"}
    settings = json.dumps({"tests": [python_suite("tests/weak.py", command="hangtool #")]})
    process = start_sensor(root, tmp_path, settings, env)
    deadline = time.monotonic() + 30

    while not marker.exists() and time.monotonic() < deadline:
        time.sleep(0.05)

    assert marker.exists()

    os.killpg(process.pid, signal.SIGTERM)

    assert process.wait(timeout=60) == 143

    findings = read(tmp_path / "findings.json")

    assert findings["stopped"] == {"measured": 0, "total": 0}
    assert findings["findings"] == []
    assert not (root / RECORD).exists()
    assert not (root / ".recognizer" / "cache" / "mutation" / "work").exists()


def test_the_live_session_registry_empties_after_a_normal_and_a_timed_out_run(tmp_path):
    runner.run_test_command([sys.executable, "-c", "pass"], tmp_path, 30)
    assert runner.LIVE == set()

    result = runner.run_test_command(
        [sys.executable, "-c", "import time; time.sleep(60)"], tmp_path, 0.3
    )

    assert result.timed_out
    assert runner.LIVE == set()


def test_a_run_with_nothing_to_mutate_leaves_the_sigterm_handler_alone(tmp_path):
    root, _ = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"
    before = signal.getsignal(signal.SIGTERM)

    assert run_mutate(root, output, mutate_settings("tests/strong.py")) == 0
    assert run_mutate(root, output, mutate_settings("tests/strong.py")) == 0
    assert signal.getsignal(signal.SIGTERM) == before


STOP_AFTER_THE_FIRST_FUNCTION = """
import os, runpy, signal, sys, time

counter, test, stop_at = sys.argv[1], sys.argv[2], int(sys.argv[3])
here = os.getcwd()

if "/work/" in here and "baseline" not in here:
    with open(counter, "a") as handle:
        handle.write("mutant\\n")

    with open(counter) as handle:
        count = len(handle.read().splitlines())

    if count == stop_at:
        import subprocess

        shell = os.getppid()
        listing = subprocess.run(
            ["ps", "-o", "ppid=", "-p", str(shell)], capture_output=True, text=True
        ).stdout
        os.killpg(os.getpgid(int(listing)), signal.SIGTERM)
        time.sleep(60)

runpy.run_path(os.path.join(here, "tests", test), run_name="__main__")
"""

ALPHA = "app/rules.py::alpha"
BETA = "app/rules.py::beta"
GAMMA = "app/rules.py::gamma"


def test_a_stopped_run_keeps_the_function_it_finished_and_the_next_run_resumes(tmp_path, capsys):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)
    script = tmp_path / "stop_after_first.py"
    script.write_text(STOP_AFTER_THE_FIRST_FUNCTION)
    settings = suite_settings(
        [sys.executable, str(script), str(tmp_path / "counter.txt"), "strong.py", "2"],
        max_workers=1,
    )

    assert start_sensor(root, tmp_path, settings).wait(timeout=60) == 143

    record = read(root / RECORD)

    assert list(record["functions"]) == [ALPHA]
    assert record["functions"][ALPHA]["verdicts"] == ["killed"]
    assert len(record["functions"][ALPHA]["body"]) == 64
    assert record["skipped"] == [BETA, GAMMA]

    findings = read(tmp_path / "findings.json")
    overlay = read(root / OVERLAY)

    assert findings["stopped"] == {"measured": 1, "total": 3}
    assert findings["partial"] == {"measured": 1, "total": 3}
    assert list(overlay["values"]["killed"]) == [ALPHA]
    assert list(read(root / SURVIVORS)["skipped"]) == [
        {"identity": BETA, "reason": "uncovered-by-budget"},
        {"identity": GAMMA, "reason": "uncovered-by-budget"},
    ]
    assert not (root / ".recognizer" / "cache" / "mutation" / "work").exists()

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 0
    assert summary(capsys) == "1 of 3 functions reused, 2 mutated, 0 skipped (uncovered-by-budget)"
    assert sorted(read(root / RECORD)["functions"]) == [ALPHA, BETA, GAMMA]
    assert read(root / RECORD)["skipped"] == []
    assert "stopped" not in read(tmp_path / "findings-overlay.json")
    assert "partial" not in read(tmp_path / "findings-overlay.json")


def test_a_run_stopped_before_its_first_function_finishes_reports_nothing_measured(tmp_path):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)
    script = tmp_path / "stop_in_the_first.py"
    script.write_text(STOP_AFTER_THE_FIRST_FUNCTION)
    settings = suite_settings(
        [sys.executable, str(script), str(tmp_path / "counter.txt"), "strong.py", "1"],
        max_workers=1,
    )

    assert start_sensor(root, tmp_path, settings).wait(timeout=60) == 143

    findings = read(tmp_path / "findings.json")

    assert findings["stopped"] == {"measured": 0, "total": 3}
    assert findings["partial"] == {"measured": 0, "total": 3}
    assert findings["findings"] == []
    assert read(root / RECORD)["functions"] == {}
    assert read(root / RECORD)["skipped"] == [ALPHA, BETA, GAMMA]
    assert not (root / ".recognizer" / "cache" / "mutation" / "work").exists()


def carry_settings(tmp_path, stop_at, **extra):
    script = tmp_path / "stop_after_first.py"
    script.write_text(STOP_AFTER_THE_FIRST_FUNCTION)

    return suite_settings(
        [
            sys.executable,
            str(script),
            str(tmp_path / "counter-carry.txt"),
            "strong.py",
            str(stop_at),
        ],
        max_workers=1,
        **extra,
    )


def change_gamma(root):
    rules = root / "app" / "rules.py"
    rules.write_text(
        rules.read_text().replace(
            "def gamma(a, b):\n    return a and b", "def gamma(a, b):\n    return b and a"
        )
    )


def test_a_stopped_run_carries_the_previous_verdicts_of_the_functions_it_did_not_reach(tmp_path):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)

    assert run_mutate(root, tmp_path / "overlay.json", carry_settings(tmp_path, 5)) == 0

    complete = read(tmp_path / "findings-overlay.json")
    first = read(root / RECORD)

    assert complete["counts"] == {"measured": 3, "total": 3}
    assert "stopped" not in complete
    assert "partial" not in complete

    change_gamma(root)

    assert (
        start_sensor(root, tmp_path, carry_settings(tmp_path, 5, incremental=False)).wait(
            timeout=60
        )
        == 143
    )

    record = read(root / RECORD)

    assert record["functions"][BETA] == first["functions"][BETA]
    assert GAMMA not in record["functions"]
    assert record["skipped"] == [BETA, GAMMA]

    findings = read(tmp_path / "findings.json")

    assert findings["counts"] == {"measured": 1, "total": 3}
    assert findings["stopped"] == {"measured": 1, "total": 3}
    assert list(read(root / OVERLAY)["values"]["killed"]) == [ALPHA]
    assert [entry["identity"] for entry in read(root / SURVIVORS)["skipped"]] == [BETA, GAMMA]


def test_a_budget_ended_run_carries_the_previous_verdicts_of_the_functions_it_did_not_reach(
    tmp_path, monkeypatch
):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)

    assert run_mutate(root, tmp_path / "overlay.json", carry_settings(tmp_path, 5)) == 0

    first = read(root / RECORD)

    change_gamma(root)

    ticker = Ticker()
    real = runner.run_function
    started = []

    def stepping(*args, **extra):
        started.append(1)
        result = real(*args, **extra)

        if len(started) == 1:
            ticker.now = 1000.0

        return result

    monkeypatch.setattr(sensor, "CLOCK", ticker)
    monkeypatch.setattr(sensor, "run_function", stepping)

    settings = carry_settings(tmp_path, 5, incremental=False, max_minutes=1)

    assert run_mutate(root, tmp_path / "overlay2.json", settings) == 0

    record = read(root / RECORD)
    unreached = record["skipped"]

    assert unreached == [BETA, GAMMA]
    assert record["functions"][BETA] == first["functions"][BETA]
    assert GAMMA not in record["functions"]

    findings = read(tmp_path / "findings-overlay2.json")

    assert findings["counts"] == {"measured": 1, "total": 3}
    assert findings["partial"] == {"measured": 1, "total": 3}
    assert "stopped" not in findings


HOLD_THE_PIPE_WHEN_STOPPING = """
import os, subprocess, sys, time

pid_file = sys.argv[1]
here = os.getcwd()

if "/work/" in here and "baseline" not in here:
    if os.fork() == 0:
        os.setsid()

        if os.fork() == 0:
            temporary = f"{pid_file}.{os.getpid()}.tmp"

            with open(temporary, "w") as handle:
                handle.write(str(os.getpid()))

            os.replace(temporary, pid_file)

            time.sleep(60)

        os._exit(0)

    time.sleep(60)
"""


def test_a_second_sigterm_during_a_stalled_wind_down_exits_at_once(tmp_path):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)
    pid_file = tmp_path / "holder.txt"
    script = tmp_path / "hold.py"
    script.write_text(HOLD_THE_PIPE_WHEN_STOPPING)
    settings = suite_settings([sys.executable, str(script), str(pid_file)], max_workers=1)
    process = start_sensor(root, tmp_path, settings)
    holder = None

    try:
        deadline = time.monotonic() + 30

        holder = wait_for_pid(pid_file, deadline)
        os.kill(process.pid, signal.SIGTERM)

        with pytest.raises(subprocess.TimeoutExpired):
            process.wait(timeout=2)

        os.kill(process.pid, signal.SIGTERM)
        started = time.monotonic()

        assert process.wait(timeout=10) == 143
        assert time.monotonic() - started < runner.STOP_GRACE_SECONDS
    finally:
        if process.poll() is None:
            process.kill()

        if holder is not None:
            try:
                os.kill(holder, signal.SIGKILL)
            except ProcessLookupError:
                pass


def test_a_group_sigterm_twice_leaves_no_sensor_behind(tmp_path):
    root, _ = mutate_repository(tmp_path)
    pid_file = tmp_path / "pid.txt"
    script = tmp_path / "hang.py"
    script.write_text(SLEEP_WHEN_STOPPING)
    settings = suite_settings(
        [sys.executable, str(script), "mutant", str(pid_file)], timeout_factor=100
    )
    process = start_sensor(root, tmp_path, settings)
    deadline = time.monotonic() + 30

    pid = wait_for_pid(pid_file, deadline)
    os.killpg(process.pid, signal.SIGTERM)
    time.sleep(0.2)

    try:
        os.killpg(process.pid, signal.SIGTERM)
    except OSError:
        pass

    started = time.monotonic()

    try:
        assert process.wait(timeout=runner.STOP_GRACE_SECONDS) == 143
        assert time.monotonic() - started < runner.STOP_GRACE_SECONDS

        deadline = time.monotonic() + 10

        while time.monotonic() < deadline:
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                break

            time.sleep(0.05)

        with pytest.raises(ProcessLookupError):
            os.kill(pid, 0)
    finally:
        if process.poll() is None:
            process.kill()


def test_a_completed_run_writes_no_stopped_key(tmp_path):
    root, _ = mutate_repository(tmp_path)
    output = tmp_path / "overlay.json"

    assert run_mutate(root, output, mutate_settings("tests/strong.py")) == 0
    assert "stopped" not in read(tmp_path / "findings-overlay.json")
    assert "partial" not in read(tmp_path / "findings-overlay.json")


def record_after_each_function(tmp_path, monkeypatch, gaps):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)
    ticker = Ticker()
    records = []
    path = root / RECORD
    monkeypatch.setattr(sensor, "CLOCK", ticker)
    gaps = iter(gaps)
    real = runner.run_function

    def run_function(*args, **extra):
        ticker.now += next(gaps)
        records.append(sorted(read(path)["functions"]) if path.exists() else None)

        return real(*args, **extra)

    monkeypatch.setattr(sensor, "run_function", run_function)
    settings = mutate_settings("tests/strong.py", max_workers=1)

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 0

    return records


def test_a_long_run_checkpoints_its_record_only_once_the_interval_has_passed(tmp_path, monkeypatch):
    interval = sensor.CHECKPOINT_SECONDS
    records = record_after_each_function(tmp_path, monkeypatch, [0, interval, 0])

    assert records == [None, None, [ALPHA, BETA]]


def event_log(capsys):
    return [
        line
        for line in event_lines(capsys.readouterr().err)
        if line["event"] not in {"stage", "estimate"}
        and not (line["event"] == "start" and line["unit"] == "suites")
    ]


def test_events_are_written_whatever_the_old_progress_switch_says(
    tmp_path, counting, capsys, monkeypatch
):
    settings, _ = counting
    root, _ = mutate_repository(tmp_path)

    monkeypatch.setenv("RECOGNIZER_PROGRESS", "0")

    assert run_mutate(root, tmp_path / "overlay.json", settings(max_workers=1)) == 0

    err = capsys.readouterr().err

    assert "recognizer-progress" not in err
    assert event_lines(err) != []


def test_progress_reports_coverage_then_functions_rising_to_the_total(tmp_path, counting, capsys):
    settings, _ = counting
    root, _ = mutate_repository(tmp_path)

    assert run_mutate(root, tmp_path / "overlay.json", settings(max_workers=1)) == 0

    lines = event_log(capsys)
    mutants = lines[2:]

    assert lines[0] == {"event": "note", "text": "Coverage run: sample"}
    assert lines[1]["event"] == "start"
    assert lines[1]["unit"] == "functions"
    assert {line["event"] for line in mutants} == {"progress"}
    assert {line["unit"] for line in mutants} == {"functions"}
    assert all("step" not in line for line in mutants)
    assert mutants[0]["done"] == 1
    assert mutants[-1]["done"] == mutants[-1]["total"]
    assert lines[1]["total"] == mutants[-1]["total"]
    assert [line["done"] for line in mutants] == sorted(line["done"] for line in mutants)
    assert {line["total"] for line in mutants} == {mutants[0]["total"]}


def test_an_unchanged_rerun_prints_one_mutants_line_with_every_function_done(
    tmp_path, counting, capsys
):
    settings, _ = counting
    root, _, output, _ = first_run(tmp_path, counting, capsys)

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert event_log(capsys) == [
        {"event": "note", "text": "Coverage run: sample"},
        {
            "event": "start",
            "total": 3,
            "unit": "functions",
            "queued": 0,
            "not_measured": {"reused": 3, "no_covered_site": 0, "out_of_scope": 0},
        },
        {"event": "progress", "done": 3, "total": 3, "unit": "functions"},
    ]


def test_reused_functions_count_as_done_from_the_first_line(tmp_path, counting, capsys):
    settings, _ = counting
    root, _, output, _ = first_run(tmp_path, counting, capsys)
    rules = root / "app" / "rules.py"
    rules.write_text(rules.read_text().replace("return a and b", "return b and a"))

    assert run_mutate(root, output, settings(max_workers=1)) == 0
    assert event_log(capsys) == [
        {"event": "note", "text": "Coverage run: sample"},
        {
            "event": "start",
            "total": 3,
            "unit": "functions",
            "queued": 1,
            "not_measured": {"reused": 2, "no_covered_site": 0, "out_of_scope": 0},
        },
        {"event": "progress", "done": 2, "total": 3, "unit": "functions"},
        {"event": "progress", "done": 3, "total": 3, "unit": "functions"},
    ]


def test_start_event_reports_queued_and_not_measured_counts(tmp_path, capsys):
    fixture = tmp_path / "fixture"
    shutil.copytree(STOP_FIXTURE, fixture)
    (fixture / "app" / "other.py").write_text("def omega(a, b):\n    return a and b\n")
    lcov = fixture / "coverage" / "lcov.info"
    lcov.write_text(lcov.read_text() + "SF:app/other.py\nDA:1,1\nDA:2,1\nend_of_record\n")
    scan = json.loads((fixture / "scan.python.json").read_text())
    scan["files"].append({"path": "app/other.py", "hash": "1" * 64})
    scan["modules"].append({"id": "app/other.py"})
    (fixture / "scan.python.json").write_text(json.dumps(scan))
    root, _ = mutate_repository(tmp_path, fixture)
    output = tmp_path / "overlay.json"
    settings = mutate_settings("tests/strong.py", max_workers=1)

    assert run_mutate(root, output, settings) == 0

    capsys.readouterr()
    (root / "coverage" / "lcov.info").write_text(
        (root / "coverage" / "lcov.info")
        .read_text()
        .replace("end_of_record", "DA:13,0\nDA:14,0\nend_of_record", 1)
    )
    changed = root / "app" / "rules.py"
    changed.write_text(changed.read_text() + "\n\ndef delta(a, b):\n    return a and b\n")
    changed.write_text(
        changed.read_text().replace(
            "def alpha(a, b):\n    return a and b", "def alpha(a, b):\n    return b and a", 1
        )
    )
    modules = tmp_path / "modules.json"
    modules.write_text(json.dumps(["app/rules.py"]))

    assert run_mutate(root, output, settings, "--modules", str(modules)) == 0

    start = event_log(capsys)[1]

    assert start["event"] == "start"
    assert start["queued"] == 1
    assert start["not_measured"] == {"reused": 2, "no_covered_site": 1, "out_of_scope": 1}
    assert (
        start["queued"] + sum(start["not_measured"][key] for key in ("reused", "no_covered_site"))
        == start["total"]
    )


def test_a_run_cut_by_the_budget_ends_short_of_the_total(tmp_path, counting, capsys, monkeypatch):
    settings, _ = counting
    root, _ = mutate_repository(tmp_path)
    ticks = iter([0.0, 0.0])

    monkeypatch.setattr(sensor, "CLOCK", lambda: next(ticks, 1000.0))

    assert run_mutate(root, tmp_path / "overlay.json", settings(max_workers=1, max_minutes=1)) == 0

    mutants = [line for line in event_log(capsys) if line["event"] == "progress"]

    assert mutants[0]["done"] == 1
    assert mutants[-1]["done"] < mutants[-1]["total"]


def test_a_run_killed_after_a_checkpoint_keeps_it_and_the_rerun_does_only_the_rest(
    tmp_path, monkeypatch
):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)
    ticker = Ticker()
    monkeypatch.setattr(sensor, "CLOCK", ticker)
    real = runner.run_function
    calls = []

    def killed_from_the_second(*args, **extra):
        calls.append(1)
        ticker.now += sensor.CHECKPOINT_SECONDS

        if len(calls) >= 2:
            raise RuntimeError("killed")

        return real(*args, **extra)

    monkeypatch.setattr(sensor, "run_function", killed_from_the_second)
    settings = mutate_settings("tests/strong.py", max_workers=1)

    with pytest.raises(RuntimeError):
        run_mutate(root, tmp_path / "overlay.json", settings)

    document = read(tmp_path / "findings-overlay.json")

    assert document["partial"] == {"measured": 1, "total": 3}
    assert "stopped" not in document
    assert list(read(root / RECORD)["functions"]) == [ALPHA]
    assert list(read(root / OVERLAY)["values"]["killed"]) == [ALPHA]

    calls.clear()
    monkeypatch.setattr(
        sensor, "run_function", lambda *args, **extra: (calls.append(1), real(*args, **extra))[1]
    )

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 0
    assert len(calls) == 2
    assert "partial" not in read(tmp_path / "findings-overlay.json")


def test_each_checkpoint_counts_only_settled_functions_and_the_last_is_complete(
    tmp_path, monkeypatch
):
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)
    ticker = Ticker()
    monkeypatch.setattr(sensor, "CLOCK", ticker)
    real = runner.run_function
    seen = []
    findings = tmp_path / "findings-overlay.json"

    def stepping(*args, **extra):
        ticker.now += sensor.CHECKPOINT_SECONDS
        seen.append(read(findings).get("partial") if findings.exists() else None)

        return real(*args, **extra)

    monkeypatch.setattr(sensor, "run_function", stepping)
    settings = mutate_settings("tests/strong.py", max_workers=1)

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 0
    assert seen == [None, {"measured": 1, "total": 3}, {"measured": 2, "total": 3}]
    assert "partial" not in read(findings)


def findings_writes(monkeypatch, path):
    from recognizer_sensors import cli

    writes = []
    real = cli.write_atomically

    def spy(text, target):
        if target == path:
            writes.append(json.loads(text).get("partial"))

        return real(text, target)

    monkeypatch.setattr(cli, "write_atomically", spy)

    return writes


def test_a_checkpoint_writes_only_once_the_gap_reaches_the_interval(tmp_path, monkeypatch):
    interval = sensor.CHECKPOINT_SECONDS
    root, _ = mutate_repository(tmp_path, STOP_FIXTURE)
    ticker = Ticker()
    monkeypatch.setattr(sensor, "CLOCK", ticker)
    writes = findings_writes(monkeypatch, tmp_path / "findings-overlay.json")
    real = runner.run_function
    gaps = iter([interval - 1, 1, interval])
    seen = []

    def stepping(*args, **extra):
        ticker.now += next(gaps)
        seen.append(len(writes))

        return real(*args, **extra)

    monkeypatch.setattr(sensor, "run_function", stepping)

    assert (
        run_mutate(
            root, tmp_path / "overlay.json", mutate_settings("tests/strong.py", max_workers=1)
        )
        == 0
    )
    assert seen == [0, 0, 1]
    assert writes == [{"measured": 2, "total": 3}, None, None]


FIVE_FUNCTIONS = (
    "\n\n\n".join(
        f"def {name}(a, b):\n    return {body}"
        for name, body in [
            ("r", "a and b"),
            ("d", "a and b"),
            ("a", "a and b"),
            ("b", "a and b"),
            ("c", "a and b"),
        ]
    )
    + "\n"
)
FIVE_COVERAGE = (
    "SF:app/rules.py\n"
    + "".join(
        f"DA:{line},{0 if line in (5, 6) else 1}\n" for line in (1, 2, 5, 6, 9, 10, 13, 14, 17, 18)
    )
    + "end_of_record\n"
)
FIVE_TESTS = """import os
import sys

sys.path.insert(0, os.getcwd())

from app.rules import a, b, c, r

for function in (r, a, b, c):
    assert function(True, True) is True
    assert function(True, False) is False
    assert function(False, True) is False
"""


def five_function_fixture(tmp_path):
    fixture = tmp_path / "fixture"
    shutil.copytree(STOP_FIXTURE, fixture)
    (fixture / "app" / "rules.py").write_text(FIVE_FUNCTIONS)
    (fixture / "coverage" / "lcov.info").write_text(FIVE_COVERAGE)
    (fixture / "tests" / "strong.py").write_text(FIVE_TESTS)

    return fixture


def test_the_worked_example_counts_reused_and_uncovered_targets_as_measured(tmp_path, monkeypatch):
    root, _ = mutate_repository(tmp_path, five_function_fixture(tmp_path))
    settings = mutate_settings("tests/strong.py", max_workers=1)

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 0

    rules = root / "app" / "rules.py"
    reordered = FIVE_FUNCTIONS.split("def a(")
    rules.write_text(reordered[0] + "def a(" + reordered[1].replace("a and b", "b and a"))

    ticker = Ticker()
    monkeypatch.setattr(sensor, "CLOCK", ticker)
    writes = findings_writes(monkeypatch, tmp_path / "findings-overlay.json")
    real = runner.run_function
    ran = []

    def stepping(*args, **extra):
        ticker.now += sensor.CHECKPOINT_SECONDS
        ran.append(len(writes))

        return real(*args, **extra)

    monkeypatch.setattr(sensor, "run_function", stepping)

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 0
    assert ran == [0, 1, 2]
    assert writes[0] == {"measured": 3, "total": 5}
    assert writes[1] == {"measured": 4, "total": 5}


def test_a_scoped_run_keeps_the_out_of_scope_functions_in_the_total(tmp_path, monkeypatch):
    fixture = tmp_path / "fixture"
    shutil.copytree(STOP_FIXTURE, fixture)
    (fixture / "app" / "other.py").write_text("def omega(a, b):\n    return a and b\n")
    (fixture / "coverage" / "lcov.info").write_text(
        (fixture / "coverage" / "lcov.info").read_text()
        + "SF:app/other.py\nDA:1,1\nDA:2,1\nend_of_record\n"
    )
    scan = json.loads((fixture / "scan.python.json").read_text())
    scan["files"].append({"path": "app/other.py", "hash": "1" * 64})
    scan["modules"].append({"id": "app/other.py"})
    (fixture / "scan.python.json").write_text(json.dumps(scan))
    root, _ = mutate_repository(tmp_path, fixture)
    modules = tmp_path / "modules.json"
    modules.write_text(json.dumps(["app/rules.py"]))
    ticker = Ticker()
    monkeypatch.setattr(sensor, "CLOCK", ticker)
    writes = findings_writes(monkeypatch, tmp_path / "findings-overlay.json")
    real = runner.run_function

    def stepping(*args, **extra):
        ticker.now += sensor.CHECKPOINT_SECONDS

        return real(*args, **extra)

    monkeypatch.setattr(sensor, "run_function", stepping)
    settings = mutate_settings("tests/strong.py", max_workers=1)

    assert run_mutate(root, tmp_path / "overlay.json", settings, "--modules", str(modules)) == 0
    assert writes[0] == {"measured": 1, "total": 4}
    assert writes[-1] == {"measured": 3, "total": 4}


def scoped_two_module_run(tmp_path, monkeypatch, budget_after_first):
    fixture = tmp_path / "fixture"
    shutil.copytree(STOP_FIXTURE, fixture)
    (fixture / "app" / "other.py").write_text("def omega(a, b):\n    return a and b\n")
    (fixture / "coverage" / "lcov.info").write_text(
        (fixture / "coverage" / "lcov.info").read_text()
        + "SF:app/other.py\nDA:1,1\nDA:2,1\nend_of_record\n"
    )
    scan = json.loads((fixture / "scan.python.json").read_text())
    scan["files"].append({"path": "app/other.py", "hash": "1" * 64})
    scan["modules"].append({"id": "app/other.py"})
    (fixture / "scan.python.json").write_text(json.dumps(scan))
    root, _ = mutate_repository(tmp_path, fixture)
    modules = tmp_path / "modules.json"
    modules.write_text(json.dumps(["app/rules.py"]))
    ticker = Ticker()
    started = []
    real = runner.run_function

    def stepping(*args, **extra):
        started.append(1)
        result = real(*args, **extra)

        if budget_after_first and len(started) == 1:
            ticker.now = 1000.0

        return result

    monkeypatch.setattr(sensor, "CLOCK", ticker)
    monkeypatch.setattr(sensor, "run_function", stepping)
    settings = (
        mutate_settings("tests/strong.py", max_workers=1, max_minutes=1)
        if budget_after_first
        else mutate_settings("tests/strong.py", max_workers=1)
    )

    assert run_mutate(root, tmp_path / "overlay.json", settings, "--modules", str(modules)) == 0

    return read(tmp_path / "findings-overlay.json")


def test_a_complete_scoped_run_writes_partial_and_ok_suites(tmp_path, monkeypatch):
    findings = scoped_two_module_run(tmp_path, monkeypatch, False)

    assert findings["partial"] == {"measured": 3, "total": 4}
    assert findings["suites"]
    assert all(suite["status"] == "ok" for suite in findings["suites"])


def test_a_budget_limited_scoped_run_writes_a_partial_suite(tmp_path, monkeypatch):
    findings = scoped_two_module_run(tmp_path, monkeypatch, True)

    assert findings["partial"] == {"measured": 1, "total": 4}
    assert "stopped" not in findings
    assert any(suite["status"] == "partial" for suite in findings["suites"])


def test_only_mutation_is_handed_a_checkpoint():
    from recognizer_sensors.registry import SHIPPED

    assert {name for name, entry in SHIPPED.items() if entry.checkpoints} == {"mutation"}


def test_copy_repository_skips_pycache_at_any_depth_and_keeps_skipping_git_and_cache(tmp_path):
    source = tmp_path / "source"
    (source / "__pycache__").mkdir(parents=True)
    (source / "__pycache__" / "top.cpython-313.pyc").write_bytes(b"x")
    (source / "pkg" / "__pycache__").mkdir(parents=True)
    (source / "pkg" / "__pycache__" / "mod.cpython-313.pyc").write_bytes(b"x")
    (source / "pkg" / "mod.py").write_text("x = 1\n")
    (source / "pkg" / "stray.pyc").write_bytes(b"x")
    (source / ".git").mkdir()
    (source / ".git" / "HEAD").write_text("ref")
    (source / ".recognizer" / "cache").mkdir(parents=True)
    (source / ".recognizer" / "cache" / "scan.json").write_text("{}")
    (source / ".recognizer" / "policy.yaml").write_text("a: 1\n")

    destination = tmp_path / "copy"
    repository_copy.copy_repository(source, destination)

    copied = sorted(str(path.relative_to(destination)) for path in destination.rglob("*"))

    assert copied == [".recognizer", ".recognizer/policy.yaml", "pkg", "pkg/mod.py"]


def git_repository(root, tracked, untracked=(), ignore=""):
    root.mkdir(parents=True, exist_ok=True)

    for relative in (*tracked, *untracked):
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(relative)

    (root / ".gitignore").write_text(ignore)
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    subprocess.run(["git", "add", ".gitignore", *tracked], cwd=root, check=True)

    return root


def ignored_file(root, relative):
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("ignored")


def copied_files(destination):
    return sorted(
        str(path.relative_to(destination))
        for path in destination.rglob("*")
        if path.is_file() and not path.is_symlink() or path.is_symlink()
    )


def test_copy_repository_holds_tracked_and_untracked_files_and_leaves_ignored_folders_out(tmp_path):
    source = git_repository(
        tmp_path / "source",
        ["kept.py", "gone.py", "pkg/mod.py"],
        ["fresh.py"],
        ".worktrees/\n.venv/\n.pytest_cache/\n",
    )
    (source / "gone.py").unlink()
    ignored_file(source, ".worktrees/x/file")
    ignored_file(source, ".venv/lib/x")
    ignored_file(source, ".pytest_cache/y")
    destination = tmp_path / "copy"

    repository_copy.copy_repository(source, destination)

    assert copied_files(destination) == [".gitignore", "fresh.py", "kept.py", "pkg/mod.py"]


def test_copy_repository_carries_no_folder_by_name(tmp_path):
    source = git_repository(
        tmp_path / "source",
        ["a.js", "app/b.js", "rust/Cargo.toml", "settings.gradle.kts", "Dotnet/App.csproj"],
        (),
        "node_modules/\ntarget/\nbuild/\n.gradle/\nobj/\nbin/\n",
    )

    for folder in (
        "node_modules/x/index.js",
        "app/node_modules/y/index.js",
        "rust/target/debug/x",
        "build/classes/x",
        ".gradle/y",
        "Dotnet/obj/project.assets.json",
        "Dotnet/bin/z",
    ):
        ignored_file(source, folder)

    destination = tmp_path / "copy"

    repository_copy.copy_repository(source, destination)

    assert copied_files(destination) == sorted(
        [
            ".gitignore",
            "Dotnet/App.csproj",
            "a.js",
            "app/b.js",
            "rust/Cargo.toml",
            "settings.gradle.kts",
        ]
    )


def test_copy_repository_carries_listed_paths_and_skips_missing_ones(tmp_path):
    source = git_repository(tmp_path / "source", ["a.txt"], (), "gen/\nvendor/\n.venv/\n")
    ignored_file(source, "gen/one.py")
    ignored_file(source, "vendor/two.py")
    ignored_file(source, ".venv/lib/x")
    destination = tmp_path / "copy"

    repository_copy.copy_repository(source, destination, ("gen", "missing", "vendor"))

    assert (destination / "gen/one.py").exists()
    assert (destination / "vendor/two.py").exists()
    assert not (destination / ".venv").exists()


def test_copy_repository_clones_a_listed_directory_whole(tmp_path):
    source = git_repository(tmp_path / "source", ["a.txt"])
    nested = source / "sub"
    nested.mkdir()
    (nested / "inner.txt").write_text("inner")
    subprocess.run(["git", "init", "-q"], cwd=nested, check=True)
    destination = tmp_path / "copy"

    repository_copy.copy_repository(source, destination)

    assert (destination / "sub/inner.txt").read_text() == "inner"


def test_copy_repository_falls_back_to_a_plain_copy_and_stops_trying_to_clone(
    tmp_path, monkeypatch
):
    source = git_repository(tmp_path / "source", ["a.txt", "b.txt", "c/d.txt"])
    calls = []

    def refuse(*args):
        calls.append(args)

        return -1

    monkeypatch.setitem(repository_copy.CLONE_STATE, "enabled", True)
    monkeypatch.setitem(repository_copy.CLONE_STATE, "call", refuse)
    monkeypatch.setattr(repository_copy.ctypes, "get_errno", lambda: errno.ENOTSUP)
    destination = tmp_path / "copy"

    repository_copy.copy_repository(source, destination)

    assert copied_files(destination) == [".gitignore", "a.txt", "b.txt", "c/d.txt"]
    assert len(calls) == 1


def test_copy_repository_never_clones_where_cloning_is_disabled(tmp_path, monkeypatch):
    source = git_repository(tmp_path / "source", ["a.txt"])
    calls = []
    monkeypatch.setitem(repository_copy.CLONE_STATE, "enabled", False)
    monkeypatch.setitem(repository_copy.CLONE_STATE, "call", lambda *args: calls.append(args) or 0)

    repository_copy.copy_repository(source, tmp_path / "copy")

    assert calls == []
    assert (tmp_path / "copy/a.txt").exists()


def test_writing_in_a_copy_leaves_the_original_unchanged(tmp_path):
    source = git_repository(tmp_path / "source", ["a.txt"], (), "node_modules/\n")
    ignored_file(source, "node_modules/x/index.js")
    destination = tmp_path / "copy"

    repository_copy.copy_repository(source, destination, ("node_modules",))
    (destination / "a.txt").write_text("changed")
    (destination / "node_modules/x/index.js").write_text("changed")

    assert (source / "a.txt").read_text() == "a.txt"
    assert (source / "node_modules/x/index.js").read_text() == "ignored"


@pytest.mark.parametrize("value", ["gen", ["ok", 3], ["/abs"], ["../up"], ["a/../../b"]])
def test_carry_setting_rejects_bad_values(value):
    with pytest.raises(SettingsError):
        sensor.parse_settings({"carry": value})


def test_carry_setting_accepts_relative_paths():
    assert sensor.parse_settings({"carry": ["gen", "x/y/"]})["carry"] == ("gen", "x/y")
    assert "carry" not in sensor.parse_settings({})


def check_work(root, settings, *extra):
    import contextlib
    import io

    out = io.StringIO()

    with contextlib.redirect_stdout(out):
        code = main(
            [
                "mutation",
                "check",
                "--repository",
                str(root),
                "--settings",
                settings,
                "--work",
                *extra,
            ]
        )

    assert code == 0

    return json.loads(out.getvalue())


def run_work(root, tmp_path, settings, *extra):
    assert run_mutate(root, tmp_path / "overlay.json", settings, *extra) == 0

    return read(tmp_path / "findings-overlay.json")["work"]


def test_the_planned_work_matches_what_each_run_then_performs(tmp_path):
    root, _ = mutate_repository(tmp_path)
    settings = mutate_settings("tests/strong.py")

    before = check_work(root, settings)["work"]

    assert before["unit"] == "functions"
    assert before["reusable"] == 0
    assert before["to_perform"] > 0

    first = run_work(root, tmp_path, settings)

    assert first["unit"] == "functions"
    assert first["performed"] == before["to_perform"] - 1

    unchanged = check_work(root, settings)["work"]

    assert (unchanged["to_perform"], unchanged["reusable"]) == (0, before["to_perform"])
    assert run_work(root, tmp_path, settings)["performed"] == 0

    rules = root / "app" / "rules.py"
    rules.write_text(rules.read_text().replace("return a and b", "return b and a"))

    changed = check_work(root, settings)["work"]

    assert changed["to_perform"] == 1
    assert changed["to_perform"] + changed["reusable"] == before["to_perform"]

    second = run_work(root, tmp_path, settings)

    assert second["performed"] == 1
    assert second["reused"] == before["to_perform"] - 1


def test_a_changed_covering_test_file_makes_its_functions_to_perform_and_over_counts_only_the_uncovered_one(
    tmp_path,
):
    root, _ = mutate_repository(tmp_path)
    settings = mutate_settings("tests/strong.py")
    run_work(root, tmp_path, settings)

    (root / "notes.txt").write_text("unrelated\n")

    assert check_work(root, settings)["work"]["to_perform"] == 0

    strong = root / "tests" / "strong.py"
    strong.write_text(strong.read_text() + "\nassert True\n")

    planned = check_work(root, settings)["work"]

    assert planned["to_perform"] > 0
    assert run_work(root, tmp_path, settings)["performed"] == planned["to_perform"] - 1


def test_a_different_test_command_makes_every_function_to_perform(tmp_path):
    root, _ = mutate_repository(tmp_path)
    run_work(root, tmp_path, mutate_settings("tests/strong.py"))

    work = check_work(root, mutate_settings("tests/weak.py"))["work"]

    assert work["reusable"] == 0
    assert work["to_perform"] > 0


def test_a_scoped_check_counts_only_the_functions_of_the_modules(tmp_path):
    root, _ = mutate_repository(tmp_path)
    settings = mutate_settings("tests/strong.py")
    everything = check_work(root, settings)["work"]
    scope = tmp_path / "modules.json"
    scope.write_text(json.dumps(["app/rules.py"]))
    nothing = tmp_path / "none.json"
    nothing.write_text(json.dumps(["app/missing.py"]))

    assert check_work(root, settings, "--modules", str(scope))["work"] == everything
    assert check_work(root, settings, "--modules", str(nothing))["work"] == {
        "unit": "functions",
        "to_perform": 0,
        "reusable": 0,
    }


def test_a_record_with_some_reusable_functions_gives_both_counts(tmp_path):
    root, _ = mutate_repository(tmp_path)
    settings = mutate_settings("tests/strong.py")
    total = check_work(root, settings)["work"]["to_perform"]
    run_work(root, tmp_path, settings)
    record = root / ".recognizer" / "cache" / "mutation" / "record.json"
    document = json.loads(record.read_text())
    first = sorted(document["functions"])[0]
    document["functions"][first]["body"] = "0" * 64
    record.write_text(json.dumps(document))

    work = check_work(root, settings)["work"]

    assert work["to_perform"] == 1
    assert work["reusable"] == total - 1


def budget_stepped_run(root, tmp_path, counting, monkeypatch):
    settings, _ = counting
    ticker = Ticker()
    real = runner.run_function
    started = []

    def stepping(*args, **extra):
        started.append(1)
        result = real(*args, **extra)

        if len(started) == 1:
            ticker.now = 1000.0

        return result

    monkeypatch.setattr(sensor, "CLOCK", ticker)
    monkeypatch.setattr(sensor, "run_function", stepping)

    assert run_mutate(root, tmp_path / "overlay.json", settings(max_workers=1, max_minutes=1)) == 0

    return read(tmp_path / "findings-overlay.json")


def test_a_budget_limited_run_reports_exactly_the_functions_it_finished(
    tmp_path, counting, monkeypatch
):
    root, _ = mutate_repository(tmp_path)

    findings = budget_stepped_run(root, tmp_path, counting, monkeypatch)

    assert findings["partial"] == {"measured": 2, "total": 3}
    assert findings["work"] == {"unit": "functions", "performed": 1, "reused": 0}


def test_a_budget_limited_run_of_one_suite_marks_it_ran_and_partial(
    tmp_path, counting, monkeypatch
):
    root, _ = mutate_repository(tmp_path)

    findings = budget_stepped_run(root, tmp_path, counting, monkeypatch)

    assert [(s["status"], s["ran"]) for s in findings["suites"]] == [("partial", True)]


def test_a_scoped_run_reports_performed_and_reused_without_the_carried_functions(tmp_path):
    root, _ = mutate_repository(tmp_path)
    settings = mutate_settings("tests/strong.py")
    scope = tmp_path / "modules.json"
    scope.write_text(json.dumps(["app/missing.py"]))

    work = run_work(root, tmp_path, settings, "--modules", str(scope))

    assert (work["performed"], work["reused"]) == (0, 0)


def test_crap_answers_check_without_a_work_key(tmp_path, capsys):
    root, _ = mutate_repository(tmp_path)

    code = main(
        [
            "crap",
            "check",
            "--repository",
            str(root),
            "--settings",
            mutate_settings("tests/strong.py"),
            "--work",
        ]
    )

    assert code == 0
    assert "work" not in json.loads(capsys.readouterr().out)


@pytest.mark.usefixtures("unprimed")
def test_a_failing_suite_names_itself_and_its_error_line(tmp_path, capsys):
    root, _ = mutate_repository(tmp_path)
    failing = tmp_path / "f.py"
    failing.write_text(
        "import sys; print('/v/bin/pytest: bad interpreter: No such file or directory'); sys.exit(1)"
    )
    settings = json.dumps({"tests": [python_suite(str(failing))]})

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 2
    assert capsys.readouterr().err.splitlines()[-1] == (
        "the sample suite fails before any mutation: "
        "/v/bin/pytest: bad interpreter: No such file or directory"
    )


@pytest.mark.usefixtures("unprimed")
@pytest.mark.parametrize(
    ("printed", "hinted"),
    [
        ("/v/bin/pytest: bad interpreter: No such file or directory", False),
        ("ModuleNotFoundError: No module named 'x'", True),
        ("FAILED tests/test_a.py::test_x", False),
    ],
)
def test_the_carry_hint_follows_the_error(tmp_path, capsys, printed, hinted):
    root, _ = mutate_repository(tmp_path)
    failing = tmp_path / "f.py"
    failing.write_text(f"import sys; print({printed!r}); sys.exit(1)")
    settings = json.dumps({"tests": [python_suite(str(failing))]})

    assert run_mutate(root, tmp_path / "overlay.json", settings) == 2

    assert (CARRY_HINT in capsys.readouterr().err.splitlines()) is hinted


def test_mutation_reports_its_stages_in_order(tmp_path, counting, capsys):
    settings, _ = counting
    root, _ = mutate_repository(tmp_path)

    assert run_mutate(root, tmp_path / "overlay.json", settings(max_workers=1)) == 0

    lines = event_lines(capsys.readouterr().err)
    stages = [line for line in lines if line["event"] == "stage"]
    first = next(i for i, line in enumerate(lines) if line["event"] == "stage")

    assert lines[0]["event"] == "start"
    assert first > 0
    assert [stage["index"] for stage in stages] == [1, 2]
    assert {stage["of"] for stage in stages} == {2}
    assert [stage["name"] for stage in stages] == ["Coverage run: sample", "Mutation run: sample"]
