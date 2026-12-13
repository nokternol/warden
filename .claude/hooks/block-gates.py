#!/usr/bin/env python3
"""PreToolUse hook for Bash: refuse the gates the git hooks and CI already run.

The commit hook runs Biome on staged files; the push hook runs both typechecks, the tests that
import a changed file, and dependency-cruiser; CI runs everything. An agent running them again only
spends tokens, and skipping a hook with --no-verify defeats them. An agent runs only the test it is
working on: a test file, or a folder below the top level.
"""
import json
import re
import shlex
import sys

TOP_LEVEL = {".", "./", "src", "server", "contract", "tests", "cypress", "server/__tests__"}
GATE_SCRIPTS = re.compile(
    r"^(lint|lint:ci|lint:fast|format:check|typecheck|typecheck:server|typecheck:client|"
    r"depcruise|depcruise:ci|verify|verify:fast|ci|ci:fast|test:coverage)$"
)


def deny(reason: str) -> None:
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": reason
                    + " The git hooks run the full suite and every check, and CI runs them on the whole"
                    " repo. Run TDD on one subject under test at a time: only the tests that target it.",
                }
            }
        )
    )
    sys.exit(0)


def words_of(segment: str) -> list[str]:
    try:
        return shlex.split(segment)
    except ValueError:
        return segment.split()


def strip_runner(words: list[str]) -> list[str]:
    """Drops env assignments and npx/yarn/npm/pnpm exec wrappers before the tool name."""
    while words and re.match(r"^\w+=", words[0]):
        words = words[1:]
    while words and words[0] in {"npx", "pnpx", "bunx", "exec", "--no-install"}:
        words = words[1:]
    return words


def check_vitest(args: list[str]) -> None:
    # Values of options that take one (e.g. -t "name", --project x) are not paths.
    cleaned, skip = [], False
    for a in args:
        if skip:
            skip = False
            continue
        if a in {"-t", "--testNamePattern", "--project", "--config", "-c", "--reporter", "--dir"}:
            skip = True
            continue
        if not a.startswith("-") and a not in {"run", "watch", "related"}:
            cleaned.append(a.rstrip("/") or a)
    paths = cleaned
    if not paths:
        deny("Running the whole Vitest suite is blocked.")
    if any(p in TOP_LEVEL for p in paths):
        deny(f"Running every test under a top-level folder ({', '.join(paths)}) is blocked.")


def check_segment(segment: str) -> None:
    words = strip_runner(words_of(segment.strip()))
    if not words:
        return
    tool, args = words[0], words[1:]

    if tool == "git" and ("--no-verify" in args or ("commit" in args and "-n" in args)):
        deny("Skipping git hooks with --no-verify is blocked.")
    if tool in {"tsc", "biome", "depcruise", "dependency-cruiser", "eslint"}:
        deny(f"Running {tool} is blocked.")
    if tool == "vitest":
        check_vitest(args)
    if tool in {"yarn", "npm", "pnpm", "bun"}:
        rest = args[1:] if args and args[0] == "run" else args
        if not rest:
            return
        script, script_args = rest[0], rest[1:]
        if GATE_SCRIPTS.match(script) or script in {"tsc", "biome", "depcruise", "eslint"}:
            deny(f"Running `{tool} {script}` is blocked.")
        if script in {"test", "test:run", "vitest"}:
            check_vitest(script_args)


def main() -> None:
    payload = json.load(sys.stdin)
    command = payload.get("tool_input", {}).get("command", "")
    for segment in re.split(r"&&|\|\||;|\||\n|\$\(|`|\(|\)", command):
        check_segment(segment)


main()
