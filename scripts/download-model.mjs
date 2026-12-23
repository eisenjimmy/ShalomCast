import path from "node:path";
import { fileURLToPath } from "node:url";
import { downloadSupertonicModel } from "../src/supertonic.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const targetDir = path.resolve(__dirname, "..", "models", "supertonic-3");

function fmtMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function main() {
  console.log(`Downloading Supertonic 3 ONNX model to:\n  ${targetDir}\n`);
  const result = await downloadSupertonicModel(targetDir, (ev) => {
    if (ev.status === "cached") {
      console.log(`[${ev.completedFiles}/${ev.totalFiles}] cached   ${ev.file} (${fmtMb(ev.fileTotalBytes)})`);
    } else if (ev.status === "downloading") {
      const pct = ev.fileTotalBytes > 0
        ? `${Math.min(100, Math.round((ev.fileReceivedBytes / ev.fileTotalBytes) * 100))}%`
        : fmtMb(ev.fileReceivedBytes);
      process.stdout.write(`\r[${ev.completedFiles + 1}/${ev.totalFiles}] fetching ${ev.file} ... ${pct}   `);
    } else if (ev.status === "done") {
      process.stdout.write(`\r[${ev.completedFiles}/${ev.totalFiles}] saved    ${ev.file} (${fmtMb(ev.fileTotalBytes)})        \n`);
    }
  });
  console.log(`\nDone! ${result.totalFiles} files (${fmtMb(result.totalBytesReceived)}) ready in ${result.modelDir}`);
}

main().catch((err) => {
  console.error("\nModel download failed:", err.message || err);
  process.exit(1);
});
