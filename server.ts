import dotenv from "dotenv";
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import cors from "cors";

dotenv.config({ path: import.meta.dirname + "/.env" });

const SOUNDS_DIR = process.env.SOUNDS_DIR || path.join(import.meta.dirname, "sounds");
const PORT = process.env.PORT || 3001;

const METADATA_PATH = path.join(SOUNDS_DIR, "audio-browser-metadata.json");

interface FileMeta {
  durationSeconds?: number;
  starredAt?: string | null;
}

interface MetadataMap {
  [relativePath: string]: FileMeta;
}

function readMetadata(): MetadataMap {
  try {
    if (fs.existsSync(METADATA_PATH)) {
      return JSON.parse(fs.readFileSync(METADATA_PATH, "utf-8"));
    }
  } catch (err: any) {
    console.error("Error reading metadata:", err.message);
  }
  return {};
}

function writeMetadata(meta: MetadataMap) {
  try {
    fs.writeFileSync(METADATA_PATH, JSON.stringify(meta, null, 2), "utf-8");
  } catch (err: any) {
    console.error("Error writing metadata:", err.message);
  }
}

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/metadata", (_req: Request, res: Response) => {
  res.json(readMetadata());
});

app.post("/api/metadata", (req: Request, res: Response) => {
  const { relativePath, durationSeconds, starred } = req.body;
  if (!relativePath || typeof relativePath !== "string") {
    res.status(400).json({ error: "relativePath is required" });
    return;
  }
  const meta = readMetadata();
  if (!meta[relativePath]) meta[relativePath] = {};
  if (typeof durationSeconds === "number" && isFinite(durationSeconds)) {
    meta[relativePath].durationSeconds = durationSeconds;
  }
  if (starred !== undefined) {
    meta[relativePath].starredAt = starred ? new Date().toISOString() : null;
  }
  writeMetadata(meta);
  res.json(meta[relativePath]);
});

interface AudioFile {
  name: string;
  relativePath: string;
  size: number;
  modified: string;
  durationSeconds?: number;
  starred?: boolean;
}

function scanDir(dir: string): AudioFile[] {
  const results: AudioFile[] = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...scanDir(fullPath));
      } else if (/\.(ogg|wav|mp3)$/i.test(entry.name)) {
        const stat = fs.statSync(fullPath);
        results.push({
          name: entry.name,
          relativePath: path.relative(SOUNDS_DIR, fullPath),
          size: stat.size,
          modified: stat.mtime.toISOString(),
        });
      }
    }
  } catch (err: any) {
    console.error(`Error scanning ${dir}:`, err.message);
  }
  return results;
}

let cachedFiles: AudioFile[] = [];
let cacheTime = 0;
const CACHE_TTL = 30000;

function getFiles(query?: string): AudioFile[] {
  const now = Date.now();
  if (now - cacheTime > CACHE_TTL || cachedFiles.length === 0) {
    console.log("Scanning directory:", SOUNDS_DIR);
    cachedFiles = scanDir(SOUNDS_DIR);
    cachedFiles.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    cacheTime = now;
    console.log(`Found ${cachedFiles.length} .ogg files`);
  }

  if (!query) return cachedFiles;

  const q = query.toLowerCase();
  return cachedFiles.filter((f) => f.name.toLowerCase().includes(q));
}

app.get("/api/files", (req: Request, res: Response) => {
  const { q, page, limit } = req.query;
  let files = getFiles(q as string | undefined);
  const meta = readMetadata();

  const enriched = files.map((f) => ({
    ...f,
    durationSeconds: meta[f.relativePath]?.durationSeconds,
    starred: !!meta[f.relativePath]?.starredAt,
  }));

  const pageNum = parseInt(page as string) || 1;
  const limitNum = parseInt(limit as string) || 100000;
  const total = enriched.length;
  const start = (pageNum - 1) * limitNum;
  const paged = enriched.slice(start, start + limitNum);

  res.json({ files: paged, total, page: pageNum, limit: limitNum });
});

app.get("/api/audio/*", (req: Request, res: Response) => {
  const relativePath = req.params[0];
  const fullPath = path.resolve(SOUNDS_DIR, relativePath);

  if (!fullPath.startsWith(path.resolve(SOUNDS_DIR))) {
    res.status(403).send("Forbidden");
    return;
  }

  if (!fs.existsSync(fullPath)) {
    res.status(404).send("File not found");
    return;
  }

  const stat = fs.statSync(fullPath);
  const fileSize = stat.size;
  const range = req.headers.range;
  const ext = path.extname(fullPath).toLowerCase();
  const contentType =
    ext === ".wav" ? "audio/wav" : ext === ".mp3" ? "audio/mpeg" : "audio/ogg";

  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = end - start + 1;

    const stream = fs.createReadStream(fullPath, { start, end });
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunksize,
      "Content-Type": contentType,
    });
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Content-Type": contentType,
    });
    fs.createReadStream(fullPath).pipe(res);
  }
});

const clientDist = path.join(import.meta.dirname, "client", "dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (_req: Request, res: Response) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Serving audio from: ${SOUNDS_DIR}`);
  scanDurationsInBackground();
});

async function scanDurationsInBackground() {
  const meta = readMetadata();
  const files = scanDir(SOUNDS_DIR);
  const missing = files.filter((f) => !meta[f.relativePath]?.durationSeconds);

  if (missing.length === 0) {
    console.log("All durations already cached");
    return;
  }

  console.log(`Scanning durations for ${missing.length} files...`);
  const { parseFile } = await import("music-metadata");

  let count = 0;
  for (let i = 0; i < missing.length; i++) {
    const f = missing[i];
    try {
      const result = await parseFile(
        path.join(SOUNDS_DIR, f.relativePath)
      );
      if (result.format.duration && isFinite(result.format.duration)) {
        if (!meta[f.relativePath]) meta[f.relativePath] = {};
        meta[f.relativePath].durationSeconds = result.format.duration;
        count++;
      }
    } catch {
      // skip files that can't be parsed
    }
    if (count > 0 && count % 1000 === 0) {
      writeMetadata(meta);
      console.log(
        `  Cached ${count}/${missing.length} durations...`
      );
    }
  }

  writeMetadata(meta);
  console.log(`Duration scan complete: ${count} new durations cached`);
}
