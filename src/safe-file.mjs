import { constants } from "node:fs";
import { lstat, mkdir, open, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";

export async function readJsonRegularFile(inputPath, { maxBytes }) {
  const beforeOpen = await lstat(inputPath);
  if (!beforeOpen.isFile() || beforeOpen.isSymbolicLink()) {
    throw new TypeError("JSON input must be a regular non-symbolic-link file");
  }

  const noFollow = typeof constants.O_NOFOLLOW === "number" ? constants.O_NOFOLLOW : 0;
  let handle;
  try {
    handle = await open(inputPath, constants.O_RDONLY | noFollow);
  } catch (error) {
    if (error?.code === "ELOOP") {
      throw new TypeError("JSON input must be a regular non-symbolic-link file");
    }
    throw error;
  }

  try {
    const stats = await handle.stat();
    const afterOpen = await lstat(inputPath);
    if (
      !stats.isFile()
      || !afterOpen.isFile()
      || afterOpen.isSymbolicLink()
      || beforeOpen.dev !== stats.dev
      || beforeOpen.ino !== stats.ino
      || afterOpen.dev !== stats.dev
      || afterOpen.ino !== stats.ino
    ) {
      throw new TypeError("JSON input must be a stable regular non-symbolic-link file");
    }
    if (stats.size > maxBytes) {
      throw new TypeError(`JSON input must be at most ${maxBytes} bytes`);
    }

    const source = await handle.readFile({ encoding: "utf8" });
    try {
      return JSON.parse(source);
    } catch {
      throw new TypeError("JSON input must contain valid JSON");
    }
  } finally {
    await handle.close();
  }
}

export async function writeUtf8Atomically(outputPath, contents, { mode = 0o644 } = {}) {
  if (!Number.isInteger(mode) || mode < 0 || mode > 0o777) {
    throw new TypeError("file mode must be an integer between 000 and 777");
  }

  const outputDirectory = dirname(outputPath);
  const temporaryPath = join(outputDirectory, `.${randomUUID()}.tmp`);

  await mkdir(outputDirectory, { recursive: true });

  try {
    await writeFile(temporaryPath, contents, {
      encoding: "utf8",
      flag: "wx",
      mode,
    });
    await rename(temporaryPath, outputPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}
