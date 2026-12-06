#!/usr/bin/env python3
"""Static assertions that the installed apps under apps/ cannot change or release the server.

The apps (Android, desktop) live in this repository but are built and released apart from the
server image. This check is read-only. It fails when:

- the Docker build context could contain apps/ (so an app change could alter the image);
- a tag an app release uses could start the server's image publisher;
- an app release workflow could take the repository's "latest release" from the server, or
  touch the container registry;
- the two workflows that skip image jobs for changes that cannot alter the image disagree.
"""
from __future__ import annotations

import fnmatch
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = ROOT / ".github" / "workflows"

# Tags of app releases. Server releases are vMAJOR.MINOR.PATCH and nothing else.
APP_TAG_PREFIXES = ("android-v", "desktop-v")
STABLE_SERVER_TAG = re.compile(r"^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$")
SCOPE_WORKFLOWS = ("pr-checks.yml", "native-aio-checks.yml")


def check_dockerignore(text: str) -> None:
    lines = [line.strip() for line in text.splitlines()]
    if "apps" not in lines:
        raise ValueError(".dockerignore must list `apps`, or app files enter the server image's build context")
    if any(line.startswith("!apps") for line in lines):
        raise ValueError(".dockerignore re-includes something under apps/")


def check_dockerfile(name: str, text: str) -> None:
    for number, line in enumerate(text.splitlines(), start=1):
        words = line.split()
        if not words or words[0].upper() not in ("COPY", "ADD"):
            continue
        sources = [word for word in words[1:-1] if not word.startswith("--")]
        if any(re.match(r"^(\./)?apps(/|$)", source) for source in sources):
            raise ValueError(f"{name}:{number} copies from apps/ into a server image")


def tag_patterns(workflow: str) -> list[str]:
    """The `on.push.tags` patterns of a workflow, read without a YAML parser."""
    found = re.search(r"(?m)^(\s*)tags:\s*\n((?:\1\s+-\s*.+\n)+)", workflow)
    if not found:
        return []
    return [re.sub(r"^\s*-\s*", "", line).strip().strip("\"'") for line in found.group(2).splitlines()]


def check_server_publisher(workflow: str) -> None:
    patterns = tag_patterns(workflow)
    if patterns != ["v*"]:
        raise ValueError(f"docker-publish.yml must start only on tags matching v*, found {patterns}")
    for prefix in APP_TAG_PREFIXES:
        tag = f"{prefix}1.2.3"
        if any(fnmatch.fnmatchcase(tag, pattern) for pattern in patterns):
            raise ValueError(f"The app tag {tag} would start the server image publisher")
        if STABLE_SERVER_TAG.match(tag):
            raise ValueError(f"The app tag {tag} reads as a stable server version")


def is_app_release(workflow: str) -> bool:
    return any(pattern.startswith(APP_TAG_PREFIXES) for pattern in tag_patterns(workflow))


def check_app_release(name: str, workflow: str) -> None:
    for pattern in tag_patterns(workflow):
        if not pattern.startswith(APP_TAG_PREFIXES):
            raise ValueError(f"{name} also starts on the tag pattern {pattern}; app releases use only {APP_TAG_PREFIXES}")
    if "make_latest: false" not in workflow and "--latest=false" not in workflow:
        raise ValueError(f"{name} must never mark an app release as the repository's latest (make_latest: false)")
    for forbidden in ("ghcr.io", "docker/build-push-action", "docker/login-action", "packages: write"):
        if forbidden in workflow:
            raise ValueError(f"{name} is an app release and must not touch the container registry ({forbidden})")


def scope_rule(name: str, workflow: str) -> str:
    found = re.findall(r"const allowed = (/.+/);", workflow)
    if len(found) != 1:
        raise ValueError(f"{name} must hold exactly one change-scope rule")
    return found[0]


def check_scope_rules(rules: dict[str, str]) -> None:
    if len(set(rules.values())) != 1:
        raise ValueError(f"The change-scope rules of {' and '.join(rules)} differ; keep them the same")


def self_test() -> None:
    def refused(action, *args) -> bool:
        try:
            action(*args)
        except ValueError:
            return True
        return False

    publisher = 'on:\n    push:\n        tags:\n            - "v*"\n    workflow_dispatch:\n'
    release = "on:\n  push:\n    tags:\n      - 'android-v*'\njobs:\n  x:\n    steps:\n      - with:\n          make_latest: false\n"

    check_dockerignore("docs\napps\n")
    check_dockerfile("Dockerfile", "COPY backend/src ./src\nCOPY --from=build /app/apps ./apps\n")
    check_server_publisher(publisher)
    check_app_release("apps-android-release.yml", release)
    check_scope_rules({"a": "/^x$/", "b": "/^x$/"})
    assert tag_patterns(publisher) == ["v*"] and is_app_release(release) and not is_app_release(publisher)

    weakened = [
        (check_dockerignore, "docs\nandroid\n"),
        (check_dockerignore, "apps\n!apps/shared\n"),
        (check_dockerfile, "Dockerfile", "COPY apps/shared ./shared\n"),
        (check_dockerfile, "Dockerfile", "ADD ./apps /src\n"),
        (check_server_publisher, publisher.replace('"v*"', '"*"')),
        (check_server_publisher, publisher.replace('- "v*"', '- "v*"\n            - "android-v*"')),
        (check_app_release, "r.yml", release.replace("make_latest: false", "make_latest: true")),
        (check_app_release, "r.yml", release.replace("- 'android-v*'", "- 'android-v*'\n      - 'v*'")),
        (check_app_release, "r.yml", release + "          image: ghcr.io/oxygengs/kima-hub\n"),
        (check_scope_rules, {"a": "/^x$/", "b": "/^y$/"}),
    ]
    for action, *args in weakened:
        if not refused(action, *args):
            raise AssertionError(f"Apps isolation self-test accepted a weakened input: {action.__name__} {args!r}")
    print("Apps isolation self-tests: PASS")


def main() -> int:
    if "--self-test" in sys.argv:
        self_test()
        return 0
    try:
        check_dockerignore((ROOT / ".dockerignore").read_text(encoding="utf-8"))
        for dockerfile in ("Dockerfile", "backend/Dockerfile", "frontend/Dockerfile"):
            check_dockerfile(dockerfile, (ROOT / dockerfile).read_text(encoding="utf-8"))
        check_server_publisher((WORKFLOWS / "docker-publish.yml").read_text(encoding="utf-8"))
        app_releases = 0
        for path in sorted(WORKFLOWS.glob("*.yml")):
            text = path.read_text(encoding="utf-8")
            if is_app_release(text):
                check_app_release(path.name, text)
                app_releases += 1
        check_scope_rules({name: scope_rule(name, (WORKFLOWS / name).read_text(encoding="utf-8")) for name in SCOPE_WORKFLOWS})
    except ValueError as error:
        print(f"::error::{error}", file=sys.stderr)
        return 1
    print(f"Apps isolation PASS: apps/ stays out of the server image, app tags cannot publish it ({app_releases} app release workflows checked)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
