import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import {
  Search,
  Play,
  Pause,
  FolderOpen,
  Folder,
  AlertCircle,
  ChevronRight,
  SkipBack,
  SkipForward,
  Star,
  ChevronsDownUp,
  ListEnd,
} from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Slider } from "@/components/ui/slider"
import { cn } from "@/lib/utils"
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip"

const API = "/api"

interface AudioFile {
  name: string
  relativePath: string
  size: number
  modified: string
  durationSeconds?: number
  starred?: boolean
}

interface DedupedFile {
  name: string
  relativePath: string
  playbackPath: string
  size: number
  modified: string
  extensions: string[]
  durationSeconds?: number
  starred?: boolean
}

const FORMAT_DIRS = new Set(["ogg", "wav", "mp3"])

function formatDuration(s?: number): string {
  if (s == null || !isFinite(s)) return ""
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, "0")}`
}
function ext(path: string) {
  const m = path.match(/\.(\w+)$/)
  return m ? m[1].toLowerCase() : ""
}

export function dedup(files: AudioFile[]): DedupedFile[] {
  const map = new Map<string, AudioFile[]>()
  for (const f of files) {
    const parts = f.relativePath.split("/")
    const dirs = parts.slice(0, -1)
    while (
      dirs.length > 0 &&
      FORMAT_DIRS.has(dirs[dirs.length - 1].toLowerCase())
    )
      dirs.pop()
    const base = parts[parts.length - 1].replace(/\.[^.]+$/, "")
    const key = (dirs.length ? dirs.join("/") + "/" : "") + base
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(f)
  }
  return [...map.values()].map((group) => {
    const primary =
      group.find((f) => ext(f.name) === "wav") ??
      group.find((f) => ext(f.name) === "mp3") ??
      group[0]
    const parts = primary.relativePath.split("/")
    const dirs = parts.slice(0, -1)
    while (
      dirs.length > 0 &&
      FORMAT_DIRS.has(dirs[dirs.length - 1].toLowerCase())
    )
      dirs.pop()
    const cleanPath = (dirs.length ? dirs.join("/") + "/" : "") + primary.name
    return {
      name: primary.name,
      relativePath: cleanPath,
      playbackPath: primary.relativePath,
      size: primary.size,
      modified: primary.modified,
      extensions: group
        .map((f) => ext(f.name))
        .sort((a, b) => {
          const order = ["wav", "ogg", "mp3"]
          return order.indexOf(a) - order.indexOf(b)
        }),
      durationSeconds: group.find((f) => f.durationSeconds != null)
        ?.durationSeconds,
      starred: group.some((f) => f.starred),
    }
  })
}

interface DirEntry {
  name: string
  path: string
  dirs: DirEntry[]
  files: DedupedFile[]
}

export function sortDirEntry(a: DirEntry, b: DirEntry) {
  return a.name.localeCompare(b.name)
}

export function sortFile(a: DedupedFile, b: DedupedFile) {
  return a.name.localeCompare(b.name)
}

function collectAllFiles(node: DirEntry): DedupedFile[] {
  return [...node.files, ...node.dirs.flatMap((d) => collectAllFiles(d))]
}

export function compact(nodes: DirEntry[]): DirEntry[] {
  return nodes.sort(sortDirEntry).flatMap((node) => {
    if (
      node.files.length === 0 &&
      node.dirs.length > 0 &&
      node.dirs.every((d) => FORMAT_DIRS.has(d.name.toLowerCase()))
    ) {
      return [
        {
          ...node,
          dirs: [],
          files: collectAllFiles(node).sort(sortFile),
        },
      ]
    }
    const compacted = compact(node.dirs)
    if (
      node.files.length === 0 &&
      compacted.length === 1 &&
      node.dirs.length === 1
    ) {
      const child = compacted[0]
      return [
        {
          name: node.name + "/" + child.name,
          path: child.path,
          dirs: child.dirs,
          files: child.files,
        },
      ]
    }
    return [{ ...node, dirs: compacted, files: node.files.sort(sortFile) }]
  })
}

export function buildTree(files: DedupedFile[]): DirEntry[] {
  const root: DirEntry = { name: "", path: "", dirs: [], files: [] }
  for (const file of files) {
    const parts = file.relativePath.split("/")
    let node = root
    let currentPath = ""
    for (let i = 0; i < parts.length - 1; i++) {
      currentPath += (currentPath ? "/" : "") + parts[i]
      let child = node.dirs.find((d) => d.name === parts[i])
      if (!child) {
        child = { name: parts[i], path: currentPath, dirs: [], files: [] }
        node.dirs.push(child)
      }
      node = child
    }
    node.files.push(file)
  }
  if (root.files.length > 0) {
    root.dirs.push({
      name: "(root)",
      path: "",
      dirs: [],
      files: root.files.sort(sortFile),
    })
  }
  return compact(root.dirs)
}

export default function App() {
  const [dedupedFiles, setDedupedFiles] = useState<DedupedFile[]>([])
  const [total, setTotal] = useState(0)
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [currentFile, setCurrentFile] = useState<DedupedFile | null>(null)
  const [autoNext, setAutoNext] = useState(false)

  const [sidebarWidth, setSidebarWidth] = useState(208)
  const sidebarRef = useRef<HTMLDivElement>(null)
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set())
  const [selectedDir, setSelectedDir] = useState<string | null>(null)

  const resizing = useRef(false)

  function startResize(e: React.MouseEvent) {
    e.preventDefault()
    resizing.current = true
    const startX = e.clientX
    const startW = sidebarRef.current?.offsetWidth ?? sidebarWidth
    function onMove(ev: MouseEvent) {
      if (!resizing.current || !sidebarRef.current) return
      sidebarRef.current.style.width = `${Math.max(120, Math.min(600, startW + ev.clientX - startX))}px`
    }
    function onUp() {
      resizing.current = false
      if (sidebarRef.current) setSidebarWidth(sidebarRef.current.offsetWidth)
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
  }

  const fetchFiles = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ limit: "100000" })
      if (query) params.set("q", query)
      const res = await fetch(`${API}/files?${params}`)
      if (!res.ok) throw new Error(`Server error: ${res.status}`)
      const data = await res.json()
      const df = dedup(data.files)
      setDedupedFiles(df)
      setTotal(data.total)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [query])

  useEffect(() => {
    fetchFiles()
  }, [fetchFiles])

  const tree = useMemo(() => buildTree(dedupedFiles), [dedupedFiles])

  useEffect(() => {
    setExpandedDirs(new Set(tree.map((d) => d.path)))
  }, [tree])

  const displayedFiles = useMemo(() => {
    if (selectedDir) {
      return dedupedFiles.filter((f) =>
        f.relativePath.startsWith(selectedDir + "/")
      )
    }
    return dedupedFiles
  }, [dedupedFiles, selectedDir])

  function displayPath(f: DedupedFile) {
    const parts = f.relativePath.split("/").slice(0, -1)
    const filtered = parts.filter((p) => !FORMAT_DIRS.has(p.toLowerCase()))
    return filtered.join("/") || "(root)"
  }

  const groupedFiles = useMemo(() => {
    const groups = new Map<string, DedupedFile[]>()
    for (const f of displayedFiles) {
      const dir = displayPath(f)
      if (!groups.has(dir)) groups.set(dir, [])
      groups.get(dir)!.push(f)
    }
    return groups
  }, [displayedFiles])

  const breadcrumb = useMemo(() => {
    if (!selectedDir) return []
    const parts = selectedDir.split("/")
    return parts.map((name, i) => ({
      name,
      path: parts.slice(0, i + 1).join("/"),
    }))
  }, [selectedDir])

  function toggleStar(file: DedupedFile, e: React.MouseEvent) {
    e.stopPropagation()
    const nextStarred = !file.starred
    fetch(`${API}/metadata`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        relativePath: file.relativePath,
        starred: nextStarred,
      }),
    }).catch(() => {})
    setDedupedFiles((prev) =>
      prev.map((f) =>
        f.relativePath === file.relativePath
          ? { ...f, starred: nextStarred }
          : f
      )
    )
  }

  const [playId, setPlayId] = useState(0)
  const audioRef = useRef<HTMLAudioElement>(null)

  function selectFile(file: DedupedFile) {
    setCurrentFile(file)
    setPlayId((n) => n + 1)
    const audio = audioRef.current
    if (audio) {
      audio.currentTime = 0
      audio.src = `${API}/audio/${encodeURI(file.playbackPath)}`
      audio.play().catch(() => {})
    }
  }

  function getPlayerIndex() {
    if (!currentFile) return -1
    return displayedFiles.findIndex(
      (f) => f.relativePath === currentFile.relativePath
    )
  }

  function goPrev() {
    const idx = getPlayerIndex()
    if (idx > 0) selectFile(displayedFiles[idx - 1])
  }

  function goNext() {
    const idx = getPlayerIndex()
    if (idx < displayedFiles.length - 1) selectFile(displayedFiles[idx + 1])
  }

  const isCurrentFile = (f: DedupedFile) =>
    currentFile?.relativePath === f.relativePath

  function toggleDirExpand(path: string) {
    setExpandedDirs((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  function selectDir(node: DirEntry) {
    if (node.dirs.length > 0) {
      setExpandedDirs((prev) => {
        const next = new Set(prev)
        next.add(node.path)
        return next
      })
    }
    setSelectedDir(node.path)
  }

  function renderTreeNode(node: DirEntry, depth: number) {
    const hasSubdirs = node.dirs.length > 0
    const isExpanded = expandedDirs.has(node.path)
    const isSelected = selectedDir === node.path

    return (
      <div key={node.path}>
        <div
          className={cn(
            "flex w-full items-center gap-1 py-0.5 text-left text-xs hover:bg-muted/50",
            isSelected && "bg-primary/10 text-primary"
          )}
          style={{ paddingLeft: `${6 + depth * 8}px` }}
        >
          {hasSubdirs ? (
            <button
              onClick={(e) => {
                e.stopPropagation()
                toggleDirExpand(node.path)
              }}
              className="shrink-0"
            >
              <ChevronRight
                className={cn(
                  "size-3 shrink-0 transition-transform",
                  isExpanded && "rotate-90"
                )}
              />
            </button>
          ) : (
            <span className="w-1.5 shrink-0" />
          )}
          <button
            onClick={() => selectDir(node)}
            className="flex min-w-0 flex-1 items-center gap-1 truncate"
          >
            {hasSubdirs ? (
              <FolderOpen className="size-3 shrink-0 text-amber-400" />
            ) : (
              <Folder className="size-3 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
        </div>
        {isExpanded && (
          <div
            className="border-l border-border"
            style={{ marginLeft: `${10 + depth * 8}px` }}
          >
            {node.dirs.map((child) => renderTreeNode(child, depth + 1))}
            {node.dirs.length > 0 && node.files.length > 0 && (
              <div className="mx-2 border-t border-border" />
            )}
            {node.files.map((f, i) => (
              <button
                key={f.relativePath}
                onClick={() => selectFile(f)}
                className={cn(
                  "flex w-full items-center gap-2 py-0.5 pr-2 text-left text-xs hover:bg-muted/50",
                  i % 2 === 1 && "bg-muted/20",
                  isCurrentFile(f) && "bg-primary/10 text-primary"
                )}
                style={{ paddingLeft: `${depth === 0 ? 8 : 6}px` }}
              >
                <Play className="size-3 shrink-0" />
                <span className="truncate font-mono">{f.name}</span>
                <button
                  onClick={(e) => toggleStar(f, e)}
                  className="ml-auto shrink-0"
                >
                  <Star
                    className={cn(
                      "size-2.5",
                      f.starred
                        ? "fill-amber-400 text-amber-400"
                        : "text-muted-foreground/20"
                    )}
                  />
                </button>
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col">
        <audio ref={audioRef} preload="metadata" />
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2">
          <FolderOpen className="size-4 text-primary" />
          <h1 className="text-sm font-semibold">Sound Library</h1>
          <span className="text-xs text-muted-foreground">
            {total.toLocaleString()} files
          </span>
          <div className="relative ml-auto w-56">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Search..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </header>

        {error && (
          <div className="flex shrink-0 items-center gap-2 border-b border-red-500/20 bg-red-500/10 px-4 py-1.5 text-xs text-red-400">
            <AlertCircle className="size-3.5" />
            {error}
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={fetchFiles}
            >
              Retry
            </Button>
          </div>
        )}

        <div className="flex flex-1 min-h-0">
          <aside
            ref={sidebarRef}
            className="flex shrink-0 flex-col border-r border-border"
            style={{ width: sidebarWidth }}
          >
            <div className="flex shrink-0 items-center border-b border-border px-3 py-1.5">
              <span className="flex-1 text-xs font-medium text-muted-foreground">
                DIRECTORIES ({tree.length})
              </span>
              <Tooltip>
                <TooltipTrigger>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-5"
                    onClick={() => setExpandedDirs(new Set())}
                  >
                    <ChevronsDownUp className="size-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Collapse all</TooltipContent>
              </Tooltip>
            </div>
            <ScrollArea className="flex-1">
              {tree.length === 0 && !loading ? (
                <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                  No directories
                </div>
              ) : (
                tree.map((node) => renderTreeNode(node, 0))
              )}
            </ScrollArea>
          </aside>
          <div
            className="w-1 shrink-0 cursor-col-resize transition-colors hover:bg-primary/50 active:bg-primary"
            onMouseDown={startResize}
          />

          <main className="flex flex-1 flex-col min-w-0 min-h-0">
            <div className="flex shrink-0 items-center gap-1 border-b border-border px-4 py-1.5">
              <button
                onClick={() => setSelectedDir(null)}
                className={cn(
                  "text-xs hover:underline",
                  !selectedDir ? "text-foreground" : "text-muted-foreground"
                )}
              >
                All files
              </button>
              {breadcrumb.map((crumb) => (
                <span key={crumb.path} className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground">/</span>
                  <button
                    onClick={() => setSelectedDir(crumb.path)}
                    className={cn(
                      "text-xs hover:underline",
                      selectedDir === crumb.path
                        ? "text-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    {crumb.name}
                  </button>
                </span>
              ))}
            </div>

            <ScrollArea className="flex-1 min-h-0">
              <div>
                {[...groupedFiles.entries()].map(([dir, dirFiles]) => (
                  <div key={dir}>
                    <div className="sticky top-0 border-b border-border bg-background/95 px-4 py-1 backdrop-blur-sm">
                      <span className="text-xs font-medium text-muted-foreground">
                        {dir}
                      </span>
                      <span className="ml-1 text-xs text-muted-foreground/50">
                        ({dirFiles.length})
                      </span>
                    </div>
                    <div className="divide-y divide-border">
                      {dirFiles.map((f, i) => {
                        const idx = String(i + 1).padStart(
                          String(dirFiles.length).length,
                          "0"
                        )
                        return (
                          <button
                            key={f.relativePath}
                            onClick={() => selectFile(f)}
                            className={cn(
                              "flex w-full items-center gap-1.5 px-4 py-1.5 text-left text-sm transition-colors hover:bg-muted/50",
                              i % 2 === 1 && "bg-muted/20",
                              isCurrentFile(f) && "bg-primary/10"
                            )}
                          >
                            <span className="w-8 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground/40">
                              {idx}
                            </span>
                            <span className="flex size-6 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
                              <Play className="size-3" />
                            </span>
                            <span className="min-w-0 flex-1 truncate font-mono text-xs">
                              {f.name}
                            </span>
                            <span className="flex shrink-0 gap-1">
                              {f.extensions.map((e) => (
                                <span
                                  key={e}
                                  className="rounded border border-border px-1 py-px font-mono text-[10px] text-muted-foreground"
                                >
                                  {e.toUpperCase()}
                                </span>
                              ))}
                            </span>
                            <span className="flex shrink-0 items-center gap-1 pl-2">
                              <button
                                onClick={(e) => toggleStar(f, e)}
                                className="shrink-0"
                              >
                                <Star
                                  className={cn(
                                    "size-3",
                                    f.starred
                                      ? "fill-amber-400 text-amber-400"
                                      : "text-muted-foreground/30"
                                  )}
                                />
                              </button>
                              <span className="w-8 text-right text-[10px] tabular-nums text-muted-foreground/60">
                                {formatDuration(f.durationSeconds)}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
                {displayedFiles.length === 0 && !loading && (
                  <div className="px-4 py-12 text-center text-xs text-muted-foreground">
                    {query
                      ? "No files match your search."
                      : selectedDir
                        ? "No audio files in this directory."
                        : "No audio files found."}
                  </div>
                )}
                {loading && (
                  <div className="px-4 py-4 text-center text-xs text-muted-foreground">
                    Loading...
                  </div>
                )}
              </div>
            </ScrollArea>
          </main>
        </div>

        <PlayerBar
          key={playId}
          currentFile={currentFile}
          displayedFiles={displayedFiles}
          audioRef={audioRef}
          autoNext={autoNext}
          onAutoNextChange={() => setAutoNext((v) => !v)}
          onPrev={goPrev}
          onNext={goNext}
          onToggleStar={() => {
            if (!currentFile) return
            fetch(`/api/metadata`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                relativePath: currentFile.relativePath,
                starred: !currentFile.starred,
              }),
            }).catch(() => {})
            setDedupedFiles((prev) =>
              prev.map((f) =>
                f.relativePath === currentFile.relativePath
                  ? { ...f, starred: !currentFile.starred }
                  : f
              )
            )
            setCurrentFile((f) => (f ? { ...f, starred: !f.starred } : null))
          }}
        />
      </div>
    </TooltipProvider>
  )
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, "0")}`
}

function PlayerBar({
  currentFile,
  displayedFiles,
  audioRef: propsAudioRef,
  autoNext,
  onAutoNextChange,
  onPrev,
  onNext,
  onToggleStar,
}: {
  currentFile: DedupedFile | null
  displayedFiles: DedupedFile[]
  audioRef: React.RefObject<HTMLAudioElement | null>
  autoNext: boolean
  onAutoNextChange: () => void
  onPrev: () => void
  onNext: () => void
  onToggleStar: () => void
}) {
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const isSeeking = useRef(false)
  const onNextRef = useRef(onNext)
  onNextRef.current = onNext
  const autoNextRef = useRef(autoNext)
  autoNextRef.current = autoNext

  function togglePlay() {
    const audio = propsAudioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
    } else {
      audio.play().catch(() => {})
    }
  }

  function seekDrag(value: number | readonly number[]) {
    isSeeking.current = true
    const v = Array.isArray(value) ? value[0] : value
    setCurrentTime(v)
  }

  function seekCommit(value: number | readonly number[]) {
    const audio = propsAudioRef.current
    const v = Array.isArray(value) ? value[0] : value
    if (audio && isFinite(duration)) audio.currentTime = v
    setCurrentTime(v)
    isSeeking.current = false
  }

  useEffect(() => {
    const audio = propsAudioRef.current
    if (!audio || !currentFile) return

    let rafId: number
    function tick() {
      if (!isSeeking.current) setCurrentTime(audio!.currentTime)
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    function onLoadedMeta(this: HTMLAudioElement) {
      if (isFinite(this.duration)) {
        setDuration(this.duration)
        if (currentFile && currentFile.durationSeconds !== this.duration) {
          fetch(`${API}/metadata`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              relativePath: currentFile.relativePath,
              durationSeconds: this.duration,
            }),
          }).catch(() => {})
        }
      }
    }
    function onPlay() {
      setPlaying(true)
    }
    function onPause() {
      setPlaying(false)
    }
    function onEnded() {
      setPlaying(false)
      setCurrentTime(0)
      if (autoNextRef.current) onNextRef.current()
    }
    function onError() {
      setPlaying(false)
    }

    audio.addEventListener("loadedmetadata", onLoadedMeta)
    audio.addEventListener("play", onPlay)
    audio.addEventListener("pause", onPause)
    audio.addEventListener("ended", onEnded)
    audio.addEventListener("error", onError)
    if (!audio.paused) setPlaying(true)
    if (isFinite(audio.duration)) setDuration(audio.duration)
    setCurrentTime(audio.currentTime)

    return () => {
      cancelAnimationFrame(rafId)
      audio.removeEventListener("loadedmetadata", onLoadedMeta)
      audio.removeEventListener("play", onPlay)
      audio.removeEventListener("pause", onPause)
      audio.removeEventListener("ended", onEnded)
      audio.removeEventListener("error", onError)
    }
  }, [currentFile])

  const idx = currentFile
    ? displayedFiles.findIndex(
        (f) => f.relativePath === currentFile.relativePath
      )
    : -1

  return (
    <div className="relative z-10 shrink-0 border-t border-border bg-background">
      <div className="flex items-center gap-2 px-4 py-1.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-6 shrink-0"
          disabled={idx <= 0}
          onClick={onPrev}
        >
          <SkipBack className="size-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          disabled={!currentFile}
          onClick={togglePlay}
        >
          {playing ? (
            <Pause className="size-3.5" />
          ) : (
            <Play className="size-3.5" />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-6 shrink-0"
          disabled={idx >= displayedFiles.length - 1}
          onClick={onNext}
        >
          <SkipForward className="size-3" />
        </Button>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
          {currentFile ? currentFile.name : "—"}
        </span>
        <Tooltip>
          <TooltipTrigger>
            <button
              onClick={onToggleStar}
              className="shrink-0"
              disabled={!currentFile}
            >
              <Star
                className={cn(
                  "size-3",
                  currentFile?.starred
                    ? "fill-amber-400 text-amber-400"
                    : "text-muted-foreground/30"
                )}
              />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {currentFile?.starred
              ? "Remove from favorites"
              : "Add to favorites"}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger>
            <Button
              variant="ghost"
              size="icon"
              className="size-6 shrink-0"
              disabled={!currentFile}
              onClick={onAutoNextChange}
              aria-label="Auto-play next"
            >
              <ListEnd
                className={cn(
                  "size-3",
                  autoNext ? "text-foreground" : "text-muted-foreground/30"
                )}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {autoNext ? "Auto-play next on" : "Auto-play next off"}
          </TooltipContent>
        </Tooltip>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {isFinite(duration)
            ? `${formatTime(currentTime)} / ${formatTime(duration)}`
            : "--:--"}
        </span>
      </div>
      <div className="px-4 pb-1.5">
        <Slider
          value={[currentTime]}
          max={duration || 1}
          step={0.1}
          className="w-full"
          disabled={!currentFile}
          onValueChange={seekDrag}
          onValueCommitted={seekCommit}
        />
      </div>
    </div>
  )
}
