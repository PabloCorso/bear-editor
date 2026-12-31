import { afterEach, describe, expect, it, vi } from "vitest";
import { FileSession } from "./file-session";
import type { EditorStore } from "~/editor/editor-store";

describe("FileSession.openLast", () => {
  const originalWindow = globalThis.window;
  const originalIndexedDb = globalThis.indexedDB;

  afterEach(() => {
    vi.restoreAllMocks();

    if (originalWindow === undefined) {
      Reflect.deleteProperty(globalThis, "window");
    } else {
      globalThis.window = originalWindow;
    }

    if (originalIndexedDb === undefined) {
      Reflect.deleteProperty(globalThis, "indexedDB");
    } else {
      globalThis.indexedDB = originalIndexedDb;
    }
  });

  it("keeps a new blank level on reopen instead of restoring the previous file", async () => {
    globalThis.window = {} as Window & typeof globalThis;
    globalThis.indexedDB = {} as IDBFactory;

    const contents = new Uint8Array([1, 2, 3]).buffer;
    const fileHandle = {
      queryPermission: vi.fn(async () => "granted"),
      getFile: vi.fn(async () => ({
        name: "previous.lev",
        arrayBuffer: async () => contents,
      })),
    } as unknown as FileSystemFileHandle;
    const handles = new Map<string, FileSystemFileHandle>();
    const names = new Map<string, string>();
    const storage = {
      loadFileHandle: async (key: string) => handles.get(key) ?? null,
      loadFileName: async (key: string) => names.get(key) ?? null,
      persistFileHandle: async (key: string, handle: FileSystemFileHandle) => {
        handles.set(key, handle);
      },
      persistFileName: async (key: string, name: string) => {
        names.set(key, name);
      },
      clearLastFile: async () => {
        handles.clear();
        names.clear();
      },
    };
    const levelFolder = {
      hasAccess: vi.fn(async () => true),
      getLevelFileHandle: vi.fn(async () => fileHandle),
    };
    const store = {
      getState: () => ({ levelFolder }),
    } as unknown as EditorStore;
    const session = new FileSession(store, storage);
    await session.open(fileHandle);
    expect(await new FileSession(store, storage).openLast()).toEqual({
      contents,
      fileName: "previous.lev",
    });

    // New level clears the active file before the editor is reopened.
    await session.clear();
    expect(session.hasFile).toBe(false);
    expect(session.fileName).toBeUndefined();
    expect(await new FileSession(store, storage).openLast()).toBe(false);
    expect(levelFolder.getLevelFileHandle).not.toHaveBeenCalled();

    // Opening a file again should resume remembering it.
    await session.open(fileHandle);
    expect(await new FileSession(store, storage).openLast()).toEqual({
      contents,
      fileName: "previous.lev",
    });
  });

  it("restores the last file from the level folder without requiring picker support", async () => {
    globalThis.window = {} as Window & typeof globalThis;
    globalThis.indexedDB = {} as IDBFactory;

    const contents = new Uint8Array([1, 2, 3]).buffer;
    const file = {
      name: "last.lev",
      arrayBuffer: vi.fn(async () => contents),
    };
    const fileHandle = {
      getFile: vi.fn(async () => file),
    } as unknown as FileSystemFileHandle;
    const levelFolder = {
      hasAccess: vi.fn(async () => true),
      ensureAccess: vi.fn(async () => {
        throw new DOMException("User activation is required", "SecurityError");
      }),
      getLevelFileHandle: vi.fn(async () => fileHandle),
    };
    const storage = {
      clearLastFile: vi.fn(async () => undefined),
      loadFileHandle: vi.fn(async () => null),
      loadFileName: vi.fn(async () => "last.lev"),
      persistFileHandle: vi.fn(async () => undefined),
      persistFileName: vi.fn(async () => undefined),
    };
    const store = {
      getState: () => ({ levelFolder }),
    } as unknown as EditorStore;

    const session = new FileSession(store, storage);
    const result = await session.openLast();

    expect(result).toEqual({ contents, fileName: "last.lev" });
    expect(levelFolder.hasAccess).toHaveBeenCalledWith();
    expect(levelFolder.ensureAccess).not.toHaveBeenCalled();
    expect(levelFolder.getLevelFileHandle).toHaveBeenCalledWith("last.lev");
    expect(storage.persistFileHandle).toHaveBeenCalledWith(
      "last-file",
      fileHandle,
    );
    expect(storage.persistFileName).toHaveBeenCalledWith(
      "last-file-name",
      "last.lev",
    );
  });

  it("restores a stored file handle without requiring picker support", async () => {
    globalThis.window = {} as Window & typeof globalThis;
    globalThis.indexedDB = {} as IDBFactory;

    const contents = new Uint8Array([4, 5, 6]).buffer;
    const file = {
      name: "stored.lev",
      arrayBuffer: vi.fn(async () => contents),
    };
    const fileHandle = {
      queryPermission: vi.fn(async () => "granted"),
      requestPermission: vi.fn(async () => "granted"),
      getFile: vi.fn(async () => file),
    } as unknown as FileSystemFileHandle;
    const levelFolder = {
      hasAccess: vi.fn(async () => false),
      ensureAccess: vi.fn(async () => false),
      getLevelFileHandle: vi.fn(),
    };
    const storage = {
      clearLastFile: vi.fn(async () => undefined),
      loadFileHandle: vi.fn(async () => fileHandle),
      loadFileName: vi.fn(async () => null),
      persistFileHandle: vi.fn(async () => undefined),
      persistFileName: vi.fn(async () => undefined),
    };
    const store = {
      getState: () => ({ levelFolder }),
    } as unknown as EditorStore;

    const session = new FileSession(store, storage);
    const result = await session.openLast();

    expect(result).toEqual({ contents, fileName: "stored.lev" });
    expect(fileHandle.queryPermission).toHaveBeenCalledWith({ mode: "read" });
    expect(levelFolder.ensureAccess).not.toHaveBeenCalled();
    expect(storage.persistFileHandle).toHaveBeenCalledWith(
      "last-file",
      fileHandle,
    );
    expect(storage.persistFileName).toHaveBeenCalledWith(
      "last-file-name",
      "stored.lev",
    );
  });

  it("does not restore a different file with the same name from the configured folder", async () => {
    globalThis.window = {} as Window & typeof globalThis;
    globalThis.indexedDB = {} as IDBFactory;
    const rememberedHandle = {
      queryPermission: vi.fn(async () => "denied"),
      requestPermission: vi.fn(async () => "denied"),
    } as unknown as FileSystemFileHandle;
    const folderHandle = {
      isSameEntry: vi.fn(async () => false),
      getFile: vi.fn(),
    } as unknown as FileSystemFileHandle;
    const levelFolder = {
      hasAccess: vi.fn(async () => true),
      getLevelFileHandle: vi.fn(async () => folderHandle),
    };
    const storage = {
      clearLastFile: vi.fn(async () => undefined),
      loadFileHandle: vi.fn(async () => rememberedHandle),
      loadFileName: vi.fn(async () => "same.lev"),
      persistFileHandle: vi.fn(async () => undefined),
      persistFileName: vi.fn(async () => undefined),
    };
    const store = {
      getState: () => ({ levelFolder }),
    } as unknown as EditorStore;

    expect(await new FileSession(store, storage).openLast()).toBe(false);
    expect(folderHandle.isSameEntry).toHaveBeenCalledWith(rememberedHandle);
    expect(folderHandle.getFile).not.toHaveBeenCalled();
    expect(storage.persistFileHandle).not.toHaveBeenCalled();
  });

  it("preserves the current save target when a new file cannot be accepted", async () => {
    globalThis.window = {} as Window & typeof globalThis;
    const contents = new Uint8Array([1, 2, 3]).buffer;
    const makeHandle = (name: string) =>
      ({
        queryPermission: vi.fn(async () => "granted"),
        getFile: vi.fn(async () => ({
          name,
          arrayBuffer: async () => contents,
        })),
      }) as unknown as FileSystemFileHandle;
    const current = makeHandle("current.lev");
    const next = makeHandle("next.lev");
    const storage = {
      clearLastFile: vi.fn(async () => undefined),
      loadFileHandle: vi.fn(async () => null),
      loadFileName: vi.fn(async () => null),
      persistFileHandle: vi.fn(async () => undefined),
      persistFileName: vi.fn(async () => undefined),
    };
    const session = new FileSession({} as EditorStore, storage);
    await session.open(current);

    await expect(
      session.open(next, async () => {
        throw new Error("Invalid level");
      }),
    ).rejects.toThrow("Invalid level");
    expect(session.fileName).toBe("current.lev");
    expect(storage.persistFileHandle).toHaveBeenCalledTimes(1);
    expect(storage.persistFileHandle).toHaveBeenLastCalledWith(
      "last-file",
      current,
    );

    await expect(session.open(next, async () => false)).resolves.toBe(false);
    expect(session.fileName).toBe("current.lev");

    await session.open(next, async (result) => {
      expect(result.fileName).toBe("next.lev");
      expect(session.fileName).toBe("current.lev");
      return true;
    });
    expect(session.fileName).toBe("next.lev");
    expect(storage.persistFileHandle).toHaveBeenLastCalledWith(
      "last-file",
      next,
    );
  });

  it("reports denied permissions and picker errors rather than silently ignoring them", async () => {
    const picker = vi.fn();
    globalThis.window = { showOpenFilePicker: picker } as unknown as Window &
      typeof globalThis;
    const handle = {
      queryPermission: vi.fn(async () => "prompt"),
      requestPermission: vi.fn(async () => "denied"),
      getFile: vi.fn(),
    } as unknown as FileSystemFileHandle;
    const session = new FileSession({} as EditorStore);
    await expect(session.open(handle)).rejects.toThrow("Allow read access");
    expect(handle.getFile).not.toHaveBeenCalled();
    expect(session.hasFile).toBe(false);

    picker.mockRejectedValueOnce(
      new DOMException("Picker blocked", "NotAllowedError"),
    );
    await expect(session.open()).rejects.toThrow("Picker blocked");
    picker.mockRejectedValueOnce(new DOMException("Cancelled", "AbortError"));
    await expect(session.open()).resolves.toBe(false);
  });

  it("checks directory membership by handle rather than by filename", async () => {
    globalThis.window = {} as Window & typeof globalThis;
    const handle = {
      queryPermission: vi.fn(async () => "granted"),
      getFile: vi.fn(async () => ({
        name: "same.lev",
        arrayBuffer: async () => new ArrayBuffer(0),
      })),
    } as unknown as FileSystemFileHandle;
    const storage = {
      clearLastFile: vi.fn(async () => undefined),
      loadFileHandle: vi.fn(async () => null),
      loadFileName: vi.fn(async () => null),
      persistFileHandle: vi.fn(async () => undefined),
      persistFileName: vi.fn(async () => undefined),
    };
    const session = new FileSession({} as EditorStore, storage);
    await session.open(handle);
    const resolve = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(["subfolder", "same.lev"])
      .mockResolvedValueOnce(["same.lev"]);
    const directory = { resolve } as unknown as FileSystemDirectoryHandle;

    expect(await session.isInDirectory(directory)).toBe(false);
    expect(await session.isInDirectory(directory)).toBe(false);
    expect(await session.isInDirectory(directory)).toBe(true);
    expect(resolve).toHaveBeenLastCalledWith(handle);
  });
});
