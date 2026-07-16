import test from "node:test";
import assert from "node:assert/strict";

import { parseGithubLogin } from "../src/github-identity.mjs";

test("accepts a trimmed GitHub CLI login", () => {
  assert.equal(parseGithubLogin("lastrites2018\n"), "lastrites2018");
});

test("rejects empty or markup-shaped GitHub CLI output", () => {
  assert.throws(() => parseGithubLogin("\n"), /GitHub-compatible/);
  assert.throws(() => parseGithubLogin("<script>\n"), /GitHub-compatible/);
});
