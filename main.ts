// Tiny Robot Coffee Buddy Art Jam — entry program.
//
// Writes the committed AI-generated picture (robot.jpg: a tiny brass-and-
// cream robot buddy in a red scarf, holding a small coffee cup with both
// hands, heart-shaped steam, warm morning light) to the output directory
// as entry.png, the single image the judge compares.
//
// The picture is a fixed committed asset, so the output is byte-for-byte
// deterministic. The program validates it against the competition gate
// before writing: whole JPEG, at most 1 MiB, at most 1024x1024 pixels.

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 1_048_576; // 1 MiB gate limit
const MAX_DIMENSION = 1024;
const JPEG_SOI = Buffer.from([0xff, 0xd8, 0xff]);

function jpegDimensions(path: string): { width: number; height: number } {
  const data = readFileSync(path);
  if (!data.subarray(0, 3).equals(JPEG_SOI)) {
    throw new Error("robot.jpg does not start with a JPEG SOI marker");
  }
  let offset = 2;
  while (offset < data.length) {
    if (data[offset] !== 0xff) {
      throw new Error(`corrupt JPEG marker at offset ${offset}`);
    }
    const marker = data[offset + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = data.readUInt16BE(offset + 5);
      const width = data.readUInt16BE(offset + 7);
      return { width, height };
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = data.readUInt16BE(offset + 2);
    offset += 2 + length;
  }
  throw new Error("no SOF marker found in robot.jpg");
}

function main(): void {
  // The grader collects /output as another user, so the file must be
  // world-readable. Setting the process umask makes files the program
  // creates come out mode 0644 under any starting umask.
  process.umask(0o022);

  const here = dirname(fileURLToPath(import.meta.url));
  const source = join(here, "robot.jpg");

  if (!existsSync(source)) {
    throw new Error("robot.jpg is missing from the repository");
  }
  const size = statSync(source).size;
  if (size > MAX_BYTES) {
    throw new Error(`robot.jpg is ${size} bytes, over the ${MAX_BYTES}-byte limit`);
  }
  const { width, height } = jpegDimensions(source);
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    throw new Error(`robot.jpg is ${width}x${height}, over the ${MAX_DIMENSION}x${MAX_DIMENSION} limit`);
  }

  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  mkdirSync(outDir, { recursive: true });
  const destination = join(outDir, "entry.png");
  copyFileSync(source, destination);

  // Post-write guard: the file the judge reads must be the picture we
  // validated — same size and same SHA-256 as the committed source.
  const written = readFileSync(destination);
  const sourceHash = createHash("sha256").update(readFileSync(source)).digest("hex");
  const writtenHash = createHash("sha256").update(written).digest("hex");
  if (written.length !== size || writtenHash !== sourceHash) {
    throw new Error("entry.png failed post-write verification (size/hash mismatch)");
  }
  console.log(`wrote ${destination} (${width}x${height}, ${size} bytes)`);
}

main();
