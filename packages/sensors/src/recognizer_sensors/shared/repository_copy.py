import ctypes
import errno
import os
import shutil
import subprocess
import sys
from collections.abc import Callable, Collection
from pathlib import Path


def ignore_for(repository: Path) -> Callable[[str, list[str]], set[str]]:
    root = repository.resolve()

    def ignore(directory: str, names: list[str]) -> set[str]:
        here = Path(directory).resolve()

        skipped = {name for name in names if name == "__pycache__" or name.endswith(".pyc")}

        if here == root:
            skipped |= {name for name in names if name == ".git"}

        if here == root / ".recognizer":
            skipped |= {name for name in names if name == "cache"}

        return skipped

    return ignore


CLONE_NOFOLLOW = 1

FALLBACK_ERRNOS = {errno.ENOTSUP, errno.EXDEV, errno.EINVAL}

CLONE_STATE = {"enabled": sys.platform == "darwin", "call": None}


def clone_call() -> Callable[[bytes, bytes, int], int] | None:
    if CLONE_STATE["call"] is None:
        try:
            libc = ctypes.CDLL(None, use_errno=True)
            call = libc.clonefile
            call.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint32]
            call.restype = ctypes.c_int
        except (OSError, AttributeError):
            return None

        CLONE_STATE["call"] = call

    return CLONE_STATE["call"]


def clone_path(source: Path, destination: Path) -> bool:
    if not CLONE_STATE["enabled"]:
        return False

    call = clone_call()

    if call is None:
        CLONE_STATE["enabled"] = False

        return False

    if call(os.fsencode(source), os.fsencode(destination), CLONE_NOFOLLOW) == 0:
        return True

    number = ctypes.get_errno()

    if number in FALLBACK_ERRNOS:
        CLONE_STATE["enabled"] = False

        return False

    raise OSError(number, os.strerror(number), str(source))


def copy_entry(
    source: Path, destination: Path, ignore: Callable[[str, list[str]], set[str]]
) -> None:
    if os.path.lexists(destination):
        return

    destination.parent.mkdir(parents=True, exist_ok=True)

    if source.is_dir() and not source.is_symlink():
        if clone_path(source, destination):
            drop_bytecode(destination)

            return

        shutil.copytree(source, destination, symlinks=True, ignore=ignore)

        return

    if clone_path(source, destination):
        return

    shutil.copy2(source, destination, follow_symlinks=False)


def drop_bytecode(folder: Path) -> None:
    for here, names, files in os.walk(folder):
        for name in [name for name in names if name == "__pycache__"]:
            shutil.rmtree(Path(here) / name, ignore_errors=True)
            names.remove(name)

        for name in files:
            if name.endswith(".pyc"):
                (Path(here) / name).unlink(missing_ok=True)


def git_lines(repository: Path, *arguments: str) -> list[str] | None:
    try:
        done = subprocess.run(
            ["git", "-C", str(repository), "ls-files", "-z", *arguments],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            check=False,
        )
    except OSError:
        return None

    if done.returncode != 0:
        return None

    return [item.decode("utf-8", "surrogateescape") for item in done.stdout.split(b"\0") if item]


def excluded(relative: str) -> bool:
    parts = Path(relative).parts

    return (
        parts[:1] == (".git",)
        or parts[:2] == (".recognizer", "cache")
        or "__pycache__" in parts
        or relative.endswith(".pyc")
    )


def index_tracked(tracked: Collection[str]) -> dict[Path, set[str]]:
    index: dict[Path, set[str]] = {}

    for item in tracked:
        path = Path(item)
        index.setdefault(path.parent, set()).add(path.name)

    return index


def carried_by(relative: str, index: dict[Path, set[str]], carry: tuple[str, ...]) -> bool:
    return str(Path(relative.rstrip("/"))) in carry


def carried(relative: str, tracked: set[str], carry: tuple[str, ...]) -> bool:
    return carried_by(relative, index_tracked(tracked), carry)


def plan_listing(repository: Path, carry: tuple[str, ...]) -> tuple[list[str], set[str]] | None:
    listed = git_lines(repository, "--cached", "--others", "--exclude-standard")

    if listed is None:
        return None

    ignored = git_lines(repository, "--others", "--ignored", "--exclude-standard", "--directory")

    if ignored is None:
        return None

    entries = []

    for relative in dict.fromkeys(listed):
        if excluded(relative) or not os.path.lexists(repository / relative):
            continue

        entries.append(relative)

    tracked = {relative for relative in listed}
    index = index_tracked(tracked)

    for relative in ignored:
        if excluded(relative.rstrip("/")):
            continue

        if carried_by(relative, index, carry):
            entries.append(relative.rstrip("/"))

    for item in carry:
        if item not in entries and not excluded(item) and os.path.lexists(repository / item):
            entries.append(item)

    return entries, tracked


def plan_copy(repository: Path, carry: tuple[str, ...]) -> list[str] | None:
    plan = plan_listing(repository, carry)

    return None if plan is None else plan[0]


def copy_repository(
    repository: Path,
    destination: Path,
    carry: tuple[str, ...] = (),
    plan: tuple[list[str], set[str]] | None = None,
) -> None:
    entries = plan[0] if plan is not None else plan_copy(repository, tuple(carry))
    ignore = ignore_for(repository)

    if entries is None:
        shutil.copytree(repository, destination, symlinks=True, ignore=ignore)

        return

    destination.mkdir(parents=True, exist_ok=True)

    for relative in entries:
        copy_entry(repository / relative, destination / relative, ignore)
