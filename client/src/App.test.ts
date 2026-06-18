import { describe, expect, test } from "vitest"
import { buildTree, dedup, compact } from "./App"

function f(name: string, relativePath: string, extras?: string[]) {
  return {
    name,
    relativePath,
    playbackPath: relativePath,
    size: 100,
    modified: "",
    extensions: extras ?? ["ogg"],
  }
}

describe("buildTree", () => {
  test("returns empty array for no files", () => {
    expect(buildTree([])).toEqual([])
  })

  test("builds single directory with files", () => {
    const files = [f("a.ogg", "dir/a.ogg"), f("b.ogg", "dir/b.ogg")]
    const tree = buildTree(files)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("dir")
    expect(tree[0].path).toBe("dir")
    expect(tree[0].files).toHaveLength(2)
    expect(tree[0].files.map((x) => x.name)).toEqual(["a.ogg", "b.ogg"])
  })

  test("nested directories are compacted", () => {
    const files = [f("x.ogg", "a/b/x.ogg")]
    const tree = buildTree(files)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("a/b")
    expect(tree[0].path).toBe("a/b")
    expect(tree[0].files).toHaveLength(1)
    expect(tree[0].files[0].name).toBe("x.ogg")
  })

  test("directory with files is not compacted into child", () => {
    const files = [f("root.ogg", "a/root.ogg"), f("child.ogg", "a/b/child.ogg")]
    const tree = buildTree(files)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("a")
    expect(tree[0].files).toHaveLength(1)
    expect(tree[0].files[0].name).toBe("root.ogg")
    expect(tree[0].dirs).toHaveLength(1)
    expect(tree[0].dirs[0].name).toBe("b")
    expect(tree[0].dirs[0].files).toHaveLength(1)
    expect(tree[0].dirs[0].files[0].name).toBe("child.ogg")
  })

  test("multiple branches at same level", () => {
    const files = [
      f("x.ogg", "root/a/x.ogg"),
      f("y.ogg", "root/b/y.ogg"),
      f("z.ogg", "root/c/z.ogg"),
    ]
    const tree = buildTree(files)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("root")
    expect(tree[0].dirs).toHaveLength(3)
    expect(tree[0].dirs.map((d) => d.name)).toEqual(["a", "b", "c"])
  })

  test("directories are sorted", () => {
    const files = [
      f("z.ogg", "z/z.ogg"),
      f("a.ogg", "a/a.ogg"),
      f("m.ogg", "m/m.ogg"),
    ]
    const tree = buildTree(files)
    expect(tree.map((d) => d.name)).toEqual(["a", "m", "z"])
  })

  test("files within directories are sorted", () => {
    const files = [
      f("c.ogg", "dir/c.ogg"),
      f("a.ogg", "dir/a.ogg"),
      f("b.ogg", "dir/b.ogg"),
    ]
    const tree = buildTree(files)
    expect(tree[0].files.map((x) => x.name)).toEqual([
      "a.ogg",
      "b.ogg",
      "c.ogg",
    ])
  })

  test("all files appear somewhere in the tree", () => {
    const files = [
      f("a.ogg", "x/y/a.ogg"),
      f("b.ogg", "x/b.ogg"),
      f("c.ogg", "p/q/r/c.ogg"),
      f("d.ogg", "p/d.ogg"),
      f("e.ogg", "e.ogg"),
    ]
    const tree = buildTree(files)

    function collect(nodes: typeof tree): string[] {
      const names: string[] = []
      for (const node of nodes) {
        names.push(...node.files.map((x) => x.name))
        names.push(...collect(node.dirs))
      }
      return names
    }

    const collected = collect(tree).sort()
    expect(collected).toEqual(["a.ogg", "b.ogg", "c.ogg", "d.ogg", "e.ogg"])
  })

  test("deeply nested single chain compacts fully", () => {
    const files = [f("deep.ogg", "a/b/c/d/e/deep.ogg")]
    const tree = buildTree(files)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("a/b/c/d/e")
    expect(tree[0].files).toHaveLength(1)
  })

  test("root-level files appear in a (root) directory", () => {
    const files = [f("root1.ogg", "root1.ogg"), f("root2.ogg", "root2.ogg")]
    const tree = buildTree(files)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("(root)")
    expect(tree[0].files.map((x) => x.name).sort()).toEqual([
      "root1.ogg",
      "root2.ogg",
    ])
  })

  test("does not merge directories with different roots", () => {
    const files = [
      f("a.ogg", "Bundle/a.ogg"),
      f("b.ogg", "SFX/gun/b.ogg"),
      f("c.ogg", "Music/c.ogg"),
      f("d.ogg", "Shapeforms/shapes/d.ogg"),
    ]
    const tree = buildTree(files)
    const names = tree.map((d) => d.name)
    expect(names.sort()).toEqual(
      ["Bundle", "Music", "SFX/gun", "Shapeforms/shapes"].sort()
    )
  })

  test("multiple files across sibling subdirs keep parent", () => {
    const files = [
      f("a.ogg", "SFX/combat/a.ogg"),
      f("b.ogg", "SFX/ambient/b.ogg"),
    ]
    const tree = buildTree(files)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("SFX")
    expect(tree[0].files).toHaveLength(0)
    expect(tree[0].dirs).toHaveLength(2)
  })
})

describe("dedup", () => {
  test("merges ogg and wav variants into one", () => {
    const files = [
      {
        name: "sound.ogg",
        relativePath: "Bundle/Cat/ogg/sound.ogg",
        size: 100,
        modified: "",
      },
      {
        name: "sound.wav",
        relativePath: "Bundle/Cat/wav/sound.wav",
        size: 200,
        modified: "",
      },
    ]
    const result = dedup(files)
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe("sound.wav")
    expect(result[0].relativePath).toBe("Bundle/Cat/sound.wav")
    expect(result[0].playbackPath).toBe("Bundle/Cat/wav/sound.wav")
    expect(result[0].extensions.sort()).toEqual(["ogg", "wav"])
  })

  test("Bundle with multiple categories all appear in tree", () => {
    const files = [
      {
        name: "a.ogg",
        relativePath: "Bundle/Cat1/ogg/a.ogg",
        size: 100,
        modified: "",
      },
      {
        name: "a.wav",
        relativePath: "Bundle/Cat1/wav/a.wav",
        size: 200,
        modified: "",
      },
      {
        name: "b.ogg",
        relativePath: "Bundle/Cat2/ogg/b.ogg",
        size: 100,
        modified: "",
      },
      {
        name: "b.wav",
        relativePath: "Bundle/Cat2/wav/b.wav",
        size: 200,
        modified: "",
      },
    ]
    const deduped = dedup(files)
    const tree = buildTree(deduped)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("Bundle")
    expect(tree[0].dirs).toHaveLength(2)
    const names = tree[0].dirs.map((d) => d.name)
    expect(names.sort()).toEqual(["Cat1", "Cat2"])
  })

  test("Bundle survives compact when it has many children", () => {
    const files: {
      name: string
      relativePath: string
      size: number
      modified: string
    }[] = []
    for (let i = 0; i < 20; i++) {
      files.push({
        name: `sound${i}.ogg`,
        relativePath: `Bundle/Cat${i}/ogg/sound${i}.ogg`,
        size: 100,
        modified: "",
      })
    }
    const deduped = dedup(files)
    const tree = buildTree(deduped)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("Bundle")
    expect(tree[0].dirs.length).toBeGreaterThanOrEqual(20)
  })

  test("dir containing only ogg/wav children gets flattened", () => {
    const files = [
      f("a.ogg", "Bundle/SFXs/ogg/a.ogg"),
      f("a.wav", "Bundle/SFXs/wav/a.wav"),
      f("b.ogg", "Bundle/Music/ogg/b.ogg"),
      f("b.wav", "Bundle/Music/wav/b.wav"),
    ]
    const deduped = dedup(files)
    const tree = buildTree(deduped)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe("Bundle")
    expect(tree[0].dirs).toHaveLength(2)
    const names = tree[0].dirs.map((d) => d.name).sort()
    expect(names).toEqual(["Music", "SFXs"])
    for (const d of tree[0].dirs) {
      expect(d.dirs).toHaveLength(0)
      expect(d.files).toHaveLength(1)
    }
  })

  test("carries over durationSeconds from any variant", () => {
    const files = [
      {
        name: "a.ogg",
        relativePath: "d/ogg/a.ogg",
        size: 100,
        modified: "",
        durationSeconds: 10,
      },
      {
        name: "a.wav",
        relativePath: "d/wav/a.wav",
        size: 200,
        modified: "",
      },
    ]
    const result = dedup(files)
    expect(result).toHaveLength(1)
    expect(result[0].durationSeconds).toBe(10)
  })

  test("starred is true if any variant is starred", () => {
    const files = [
      {
        name: "a.ogg",
        relativePath: "d/ogg/a.ogg",
        size: 100,
        modified: "",
        starred: false,
      },
      {
        name: "a.wav",
        relativePath: "d/wav/a.wav",
        size: 200,
        modified: "",
        starred: true,
      },
    ]
    const result = dedup(files)
    expect(result).toHaveLength(1)
    expect(result[0].starred).toBe(true)
  })

  test("dedup strips trailing format dirs from primary path", () => {
    const files = [
      {
        name: "a.ogg",
        relativePath: "Bundle/Cat/ogg/a.ogg",
        size: 100,
        modified: "",
      },
      {
        name: "a.wav",
        relativePath: "Bundle/Cat/wav/a.wav",
        size: 200,
        modified: "",
      },
    ]
    const result = dedup(files)
    expect(result).toHaveLength(1)
    expect(result[0].relativePath).toBe("Bundle/Cat/a.wav")
    expect(result[0].playbackPath).toBe("Bundle/Cat/wav/a.wav")
    expect(result[0].extensions.sort()).toEqual(["ogg", "wav"])
  })

  test("dedup strips multiple trailing format dirs", () => {
    const files = [
      {
        name: "x.ogg",
        relativePath: "A/B/ogg/wav/ogg/x.ogg",
        size: 100,
        modified: "",
      },
    ]
    const result = dedup(files)
    expect(result[0].relativePath).toBe("A/B/x.ogg")
    expect(result[0].playbackPath).toBe("A/B/ogg/wav/ogg/x.ogg")
  })
})

describe("compact", () => {
  test("flattens node whose children are all format dirs", () => {
    const nodes = [
      {
        name: "SFXs",
        path: "SFXs",
        dirs: [
          {
            name: "ogg",
            path: "SFXs/ogg",
            dirs: [],
            files: [
              {
                name: "a.ogg",
                relativePath: "SFXs/ogg/a.ogg",
                playbackPath: "SFXs/ogg/a.ogg",
                size: 100,
                modified: "",
                extensions: ["ogg"],
              },
            ],
          },
          {
            name: "wav",
            path: "SFXs/wav",
            dirs: [],
            files: [
              {
                name: "a.wav",
                relativePath: "SFXs/wav/a.wav",
                playbackPath: "SFXs/wav/a.wav",
                size: 200,
                modified: "",
                extensions: ["wav"],
              },
            ],
          },
        ],
        files: [],
      },
    ]
    const result = compact(nodes)
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe("SFXs")
    expect(result[0].dirs).toHaveLength(0)
    expect(result[0].files).toHaveLength(2)
  })
})
