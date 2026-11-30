import ast
from pathlib import Path

import recognizer_sensors

PACKAGE = "recognizer_sensors"
SENSORS = ("crap", "mutation")
REGISTRY = "registry.py"


def imported_names(path: Path) -> list[tuple[int, str]]:
    names = []

    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            names.extend((node.lineno, alias.name) for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            names.append((node.lineno, node.module))
            names.extend((node.lineno, f"{node.module}.{alias.name}") for alias in node.names)

    return names


def reaches(name: str, sensor: str) -> bool:
    prefix = f"{PACKAGE}.{sensor}"

    return name == prefix or name.startswith(prefix + ".")


def cross_imports(root: Path) -> list[str]:
    found = []

    for path in sorted(root.rglob("*.py")):
        relative = path.relative_to(root)
        owner = relative.parts[0] if len(relative.parts) > 1 else None

        if relative.as_posix() == REGISTRY:
            continue

        forbidden = [sensor for sensor in SENSORS if sensor != owner]

        reported = set()

        for line, name in imported_names(path):
            if line not in reported and any(reaches(name, sensor) for sensor in forbidden):
                reported.add(line)
                found.append(f"{relative.as_posix()}:{line} imports {name}")

    return found


def test_no_sensor_package_imports_another():
    root = Path(recognizer_sensors.__file__).parent

    assert cross_imports(root) == []


def test_the_import_scan_reports_a_cross_import(tmp_path):
    (tmp_path / "crap").mkdir()
    (tmp_path / "mutation").mkdir()
    (tmp_path / "crap" / "a.py").write_text("from recognizer_sensors.mutation import b\n")
    (tmp_path / "mutation" / "b.py").write_text("VALUE = 1\n")
    (tmp_path / "c.py").write_text("import os\nfrom recognizer_sensors import crap\n")

    found = cross_imports(tmp_path)

    assert len(found) == 2
    assert found[0].startswith("c.py:2 ")
    assert found[1].startswith("crap/a.py:1 ")
