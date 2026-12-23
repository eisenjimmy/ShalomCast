import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(__dirname, "..", "build");
const sourcePath = path.join(buildDir, "icon-source.png");
const masterPngPath = path.join(buildDir, "icon.png");
const icnsPath = path.join(buildDir, "icon.icns");
const icoPath = path.join(buildDir, "icon.ico");

if (!fs.existsSync(sourcePath)) {
  throw new Error(`Missing source artwork: ${sourcePath}`);
}

function run(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: "inherit" });
  if (res.status !== 0) {
    throw new Error(`${cmd} exited with status ${res.status}`);
  }
}

function writeIco(entries, outPath) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const dirEntries = [];
  const buffers = [];

  for (const entry of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = entry.size >= 256 ? 0 : entry.size;
    dir[1] = entry.size >= 256 ? 0 : entry.size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(entry.png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    buffers.push(entry.png);
    offset += entry.png.length;
  }

  fs.writeFileSync(outPath, Buffer.concat([header, ...dirEntries, ...buffers]));
}

function buildMaskedMasterMac() {
  // Apple HIG macOS icon grid: 1024x1024 canvas with ~824x824 squircle centered + soft shadow + crisp inner rim
  const swiftCode = `
import AppKit
import CoreGraphics
import Foundation

let args = CommandLine.arguments
let srcURL = URL(fileURLWithPath: args[1])
let dstURL = URL(fileURLWithPath: args[2])

guard let srcImg = NSImage(contentsOf: srcURL),
      let cgSrc = srcImg.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
  fputs("Failed to load source image\\n", stderr)
  exit(1)
}

let size = 1024
let pad: CGFloat = 68.0
let box = CGFloat(size) - pad * 2.0
let radius: CGFloat = box * 0.2237

guard let rep = NSBitmapImageRep(
  bitmapDataPlanes: nil,
  pixelsWide: size,
  pixelsHigh: size,
  bitsPerSample: 8,
  samplesPerPixel: 4,
  hasAlpha: true,
  isPlanar: false,
  colorSpaceName: .deviceRGB,
  bytesPerRow: 0,
  bitsPerPixel: 0
) else {
  fputs("Failed to create bitmap\\n", stderr)
  exit(1)
}

NSGraphicsContext.saveGraphicsState()
let ctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.current = ctx
let cg = ctx.cgContext
cg.clear(CGRect(x: 0, y: 0, width: size, height: size))

let rect = CGRect(x: pad, y: pad, width: box, height: box)
let path = NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)

// Soft studio drop shadow
cg.saveGState()
let shadow = NSShadow()
shadow.shadowColor = NSColor(calibratedWhite: 0.0, alpha: 0.42)
shadow.shadowOffset = NSSize(width: 0, height: -14)
shadow.shadowBlurRadius = 26
shadow.set()
NSColor(calibratedRed: 0.05, green: 0.08, blue: 0.11, alpha: 1.0).setFill()
path.fill()
cg.restoreGState()

// Clip full-bleed square artwork inside the squircle mask (center crop to square if needed)
cg.saveGState()
path.addClip()
let sw = CGFloat(cgSrc.width)
let sh = CGFloat(cgSrc.height)
let side = min(sw, sh)
let cropRect = CGRect(x: (sw - side) / 2.0, y: (sh - side) / 2.0, width: side, height: side)
if let cropped = cgSrc.cropping(to: cropRect) {
  cg.interpolationQuality = .high
  cg.draw(cropped, in: rect)
}
cg.restoreGState()

// Subtle luminous inner highlight rim for macOS Sequoia depth
cg.saveGState()
path.lineWidth = 3.0
NSColor(calibratedRed: 0.56, green: 0.94, blue: 0.77, alpha: 0.22).setStroke()
path.stroke()
cg.restoreGState()

NSGraphicsContext.restoreGraphicsState()

guard let data = rep.representation(using: .png, properties: [:]) else {
  fputs("Failed to encode PNG\\n", stderr)
  exit(1)
}
try data.write(to: dstURL)
`;

  const tmpSwift = path.join(os.tmpdir(), "shalomcast-mask-icon.swift");
  fs.writeFileSync(tmpSwift, swiftCode, "utf8");
  try {
    run("swift", [tmpSwift, sourcePath, masterPngPath]);
  } finally {
    fs.rmSync(tmpSwift, { force: true });
  }
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "shalomcast-icons-"));
try {
  if (process.platform === "darwin") {
    buildMaskedMasterMac();
  } else {
    fs.copyFileSync(sourcePath, masterPngPath);
  }

  // Generate Windows .ico (Vista+ PNG-embedded multi-size)
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoEntries = [];
  for (const sz of icoSizes) {
    const out = path.join(tmpDir, `ico-${sz}.png`);
    if (process.platform === "darwin") {
      run("sips", ["-z", String(sz), String(sz), masterPngPath, "--out", out]);
    } else {
      fs.copyFileSync(masterPngPath, out);
    }
    icoEntries.push({ size: sz, png: fs.readFileSync(out) });
  }
  writeIco(icoEntries, icoPath);

  // Generate macOS .icns
  if (process.platform === "darwin") {
    const iconsetDir = path.join(tmpDir, "icon.iconset");
    fs.mkdirSync(iconsetDir, { recursive: true });
    const macSpecs = [
      ["icon_16x16.png", 16],
      ["icon_16x16@2x.png", 32],
      ["icon_32x32.png", 32],
      ["icon_32x32@2x.png", 64],
      ["icon_128x128.png", 128],
      ["icon_128x128@2x.png", 256],
      ["icon_256x256.png", 256],
      ["icon_256x256@2x.png", 512],
      ["icon_512x512.png", 512],
      ["icon_512x512@2x.png", 1024],
    ];
    for (const [filename, sz] of macSpecs) {
      const out = path.join(iconsetDir, filename);
      if (sz === 1024) {
        fs.copyFileSync(masterPngPath, out);
      } else {
        run("sips", ["-z", String(sz), String(sz), masterPngPath, "--out", out]);
      }
    }
    run("iconutil", ["-c", "icns", iconsetDir, "-o", icnsPath]);
  }

  console.log("Built icons successfully:");
  for (const p of [sourcePath, masterPngPath, icnsPath, icoPath]) {
    if (fs.existsSync(p)) {
      const sz = fs.statSync(p).size;
      console.log(`  ${path.basename(p)}: ${(sz / 1024).toFixed(1)} KB`);
    }
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
