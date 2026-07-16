import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { validateGithubLogin } from "./domain.mjs";

const execFileAsync = promisify(execFile);

export function parseGithubLogin(stdout) {
  return validateGithubLogin(String(stdout).trim());
}

export async function resolveAuthenticatedGithubLogin() {
  const { stdout } = await execFileAsync("gh", ["api", "user", "--jq", ".login"], {
    encoding: "utf8",
    maxBuffer: 4096,
    timeout: 10_000,
    windowsHide: true,
  });

  return parseGithubLogin(stdout);
}
