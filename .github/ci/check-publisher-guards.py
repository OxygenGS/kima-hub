#!/usr/bin/env python3
"""Static, no-publish assertions that the stable Docker release path blocks fixable CVEs.

Do not mistake this for an image scan: the assembled-image evaluator and the
manual review of unfixed Debian findings remain separate release gates.
"""
from pathlib import Path
import sys


RELEASES = {
    "docker-publish.yml": (
        "Scan actual AMD64 image and fail on patchable HIGH/CRITICAL",
        "Scan assembled AMD64 image for embedded secrets",
        "kima:scan",
        'check-release-metadata.py --tag "$VERSION"',
    ),
}


def step(text: str, name: str) -> str:
    marker = f"            - name: {name}\n"
    if text.count(marker) != 1:
        raise ValueError(f"Expected exactly one publication step: {name}")
    rest = text.split(marker, 1)[1]
    return rest.split("\n            - name: ", 1)[0]


def check_workflow(text: str, image: str, secret: str, tag: str, metadata: str) -> None:
    if metadata not in text:
        raise ValueError("Missing exact release-version validation")
    vuln_step = step(text, image)
    for required in (
        "trivy image", "--scanners vuln", "--severity HIGH,CRITICAL",
        "--format json", '--output "$RUNNER_TEMP/', "--exit-code 0",
        "evaluate-image-vulnerabilities.py", "--self-test", " amd64",
        tag,
    ):
        if required not in vuln_step:
            raise ValueError(f"Missing mandatory assembled-image vulnerability gate: {required}")
    for prohibited in ("--ignore-unfixed", "--ignorefile", "|| true"):
        if prohibited in vuln_step:
            raise ValueError(f"Image CVE gate may hide findings with {prohibited}")
    secrets = step(text, secret)
    for required in ("trivy image", "--scanners secret", "--exit-code 1", tag):
        if required not in secrets:
            raise ValueError(f"Missing secret scanning guard: {required}")
    if "push: true" not in text:
        raise ValueError("No publication step to protect")



def stable_job_section(text: str, name: str) -> str:
    """Return the exact YAML block for one stable publisher job."""
    import re
    marker = f"    {name}:\n"
    if text.count(marker) != 1:
        raise ValueError(f"Expected exactly one stable job: {name}")
    rest = text.split(marker, 1)[1]
    following = re.search(r"(?m)^    [a-z][a-z0-9-]*:\s*$", rest)
    return rest[:following.start()] if following else rest


def check_native_stable(text: str) -> None:
    """Both native images must be scanned before publishing a stable OCI index."""
    if 'tags:\n            - "v*"' not in text or "check-release-metadata.py --tag" not in text:
        raise ValueError("Stable release must originate from an explicitly created validated SemVer tag")
    if "group: stable-publish-all-tags" not in text or "cancel-in-progress: false" not in text:
        raise ValueError("Stable tag publications must be serialized and non-cancelling")
    if "docker/setup-qemu-action@" in text or "push: true" in text:
        raise ValueError("QEMU or unscanned direct push in stable publisher")
    if "    workflow_dispatch:\n        inputs:\n            version_tag:" not in text:
        raise ValueError("Stable publisher must accept an explicit existing tag on manual dispatch")
    tag_checkout = "ref: " + "\u0024{{ github.event_name == 'workflow_dispatch' && inputs.version_tag || github.ref }}"
    if text.count(tag_checkout) != 3:
        raise ValueError("Validation, both native builds, and release must checkout the exact stable tag")
    validate = stable_job_section(text, "validate-release")
    native = stable_job_section(text, "native-build")
    assemble = stable_job_section(text, "assemble")
    release = stable_job_section(text, "create-release")
    for required in (
        'check-release-metadata.py --tag "$VERSION"',
        'TAG_COMMIT="$(git rev-parse "refs/tags/$VERSION^{commit}")"',
        'test "$(git rev-parse HEAD)" = "$TAG_COMMIT"',
        'git merge-base --is-ancestor "$TAG_COMMIT"',
        'echo "source=$TAG_COMMIT"',
    ):
        if required not in validate:
            raise ValueError(f"Missing stable version/ancestry identity: {required}")
    for required in (
        "arch: amd64", "runner: ubuntu-latest", "arch: arm64",
        "runner: ubuntu-24.04-arm", "runs-on: ${{ matrix.runner }}",
        "fail-fast: false", "needs: [validate-release]",
        "push: false", "load: true", "platforms: linux/${{ matrix.arch }}",
        "tags: kima:stable-scan",
        "org.opencontainers.image.revision=${{ needs.validate-release.outputs.source }}",
    ):
        if required not in native:
            raise ValueError(f"Missing native build or source identity: {required}")
    build = native.find("name: Build and load native stable image without publishing")
    vuln = native.find("name: Block fixable HIGH and CRITICAL on exact native image")
    secrets = native.find("name: Block secrets embedded in exact native image")
    login = native.find("uses: docker/login-action@v3")
    stage = native.find("name: Push only the verified native staging image")
    if min(build, vuln, secrets, login, stage) < 0 or not build < vuln < secrets < login < stage:
        raise ValueError("Native image must be built and scanned twice before any staging push")
    vuln_body, secret_body, staging_body = native[vuln:secrets], native[secrets:login], native[stage:]
    for required in (
        "trivy image", "--scanners vuln", "--severity HIGH,CRITICAL", "--format json",
        "--exit-code 0", "kima:stable-scan", "evaluate-image-vulnerabilities.py --self-test",
        '"$ARCH"',
    ):
        if required not in vuln_body:
            raise ValueError(f"Missing mandatory native CVE gate: {required}")
    for required in ("trivy image", "--scanners secret", "--exit-code 1", "kima:stable-scan"):
        if required not in secret_body:
            raise ValueError(f"Missing secret gate: {required}")
    for required in ('docker tag kima:stable-scan "$stage"', 'docker push "$stage"'):
        if required not in staging_body:
            raise ValueError(f"Staging not the identical scanned local image: {required}")
    if "--ignorefile" in vuln_body or "--ignore-unfixed" in vuln_body or "|| true" in vuln_body:
        raise ValueError("Native vulnerability gate may not suppress vulnerabilities")
    if "--ignore-unfixed" in secret_body or "|| true" in secret_body:
        raise ValueError("Native secret gate may not suppress findings")
    for required in (
        "needs: [validate-release, native-build]",
        'docker buildx imagetools create -t "$stable"',
        'docker buildx imagetools inspect --raw "$stable"',
        '"linux","amd64"', '"linux","arm64"',
        'docker buildx imagetools inspect "$stable" >/dev/null 2>&1',
        "Refusing to overwrite existing stable tag", "sha256:",
    ):
        if required not in assemble:
            raise ValueError(f"Missing stable OCI-index verification: {required}")
    if assemble.find("Refusing to overwrite existing stable tag") > assemble.find('docker buildx imagetools create -t "$stable"'):
        raise ValueError("Stable tag overwrite rejection happens too late")
    if "needs: [assemble, validate-release]" not in release:
        raise ValueError("GitHub release must wait for validated multiarch image")
    import re
    for command in text.splitlines():
        if any(token in command for token in ("imagetools create", "docker tag ", "tags:")):
            if re.search(r":latest(?:['\"\s]|$)", command) and command.strip() != LATEST_PROMOTION:
                raise ValueError("Stable tag workflow may only point latest at the verified stable manifest")
    # :latest follows the newest stable release. It may only be the manifest that was just
    # verified, and only when no higher stable version exists.
    promotion = assemble.find(LATEST_PROMOTION)
    if promotion < 0 or assemble.count(":latest\" ") != 2:
        raise ValueError("Stable tag workflow must point latest at the verified stable manifest, once")
    if not assemble.find("Both native architectures present in stable OCI index") < assemble.find('if [ "$newest" = "$VERSION" ]; then') < promotion:
        raise ValueError("latest is moved before the stable manifest is verified")
    for required in ("sort -V | tail -n 1", 'if [ "$newest" = "$VERSION" ]; then', 'test "$latest_digest" = "$digest"'):
        if required not in assemble:
            raise ValueError(f"Missing latest promotion guard: {required}")


LATEST_PROMOTION = 'docker buildx imagetools create -t "${IMAGE}:latest" "${IMAGE}@${digest}"'


def stable_self_test() -> None:
    root = Path(__file__).resolve().parents[2]
    original = (root / ".github/workflows/docker-publish.yml").read_text(encoding="utf-8")
    check_native_stable(original)
    for old, new in (
        ("arch: arm64", "arch: unsupported"),
        ("--scanners vuln", "--scanners fs"),
        ("--scanners secret", "--scanners vuln"),
        ("--exit-code 1", "--exit-code 0"),
        ("needs: [validate-release, native-build]", "needs: [validate-release]"),
        ('docker tag kima:stable-scan "$stage"', 'docker tag unscanned:image "$stage"'),
        ("push: false", "push: true"),
        ('git merge-base --is-ancestor "$TAG_COMMIT"', 'git merge-base --is-ancestor "$GITHUB_SHA"'),
        ('test "$(git rev-parse HEAD)" = "$TAG_COMMIT"', 'test "yes" = "yes"'),
        ('"${IMAGE}:latest" "${IMAGE}@${digest}"', '"${IMAGE}:latest" "${IMAGE}:stable-stage-${VERSION}-${short}-amd64"'),
        ('if [ "$newest" = "$VERSION" ]; then', 'if true; then'),
        ('test "$latest_digest" = "$digest"', 'true'),
    ):
        modified = original.replace(old, new, 1)
        if modified == original:
            raise AssertionError(f"Missing negative-test anchor: {old}")
        try:
            check_native_stable(modified)
        except ValueError:
            pass
        else:
            raise AssertionError(f"Unsafe stable publishing mutation accepted: {old}")
    print("Native stable publisher safety tests: PASS")


def self_test() -> None:
    image_step = RELEASES["docker-publish.yml"][0]
    secret_step = RELEASES["docker-publish.yml"][1]
    tag = RELEASES["docker-publish.yml"][2]
    meta = RELEASES["docker-publish.yml"][3]
    example = (
        meta + "\n" +
        f"            - name: {image_step}\n"
        f"              run: trivy image --scanners vuln --severity HIGH,CRITICAL "
        f'--format json --output "$RUNNER_TEMP/file.json" --exit-code 0 {tag}\n'
        '                  python3 .github/ci/evaluate-image-vulnerabilities.py --self-test\n'
        '                  python3 .github/ci/evaluate-image-vulnerabilities.py "$RUNNER_TEMP/file.json" amd64\n'
        f"            - name: {secret_step}\n"
        f"              run: trivy image --scanners secret --exit-code 1 {tag}\n"
        "              push: true\n"
    )
    check_workflow(example, image_step, secret_step, tag, meta)
    for broken in (
        example.replace("--scanners vuln", "--scanners vuln --ignorefile .trivyignore"),
        example.replace("--exit-code 1", "--exit-code 0"),
        example.replace("evaluate-image-vulnerabilities.py", "unverified-image-evaluator.py"),
    ):
        try:
            check_workflow(broken, image_step, secret_step, tag, meta)
        except ValueError:
            pass
        else:
            raise AssertionError("Publishing guard self-test accepted a weakened workflow")
    print("Publishing-image gate self-tests: PASS")


def main() -> int:
    try:
        self_test()
        root = Path(__file__).resolve().parents[2]
        stable = (root / ".github/workflows/docker-publish.yml").read_text(encoding="utf-8")
        check_native_stable(stable)
        stable_self_test()
        print("PASS: stable image validates both native architectures without QEMU; latest only from the verified manifest")
    except (OSError, ValueError, AssertionError) as error:
        print(f"Publisher safety check FAILED: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
