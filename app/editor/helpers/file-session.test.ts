import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileSession } from "./file-session";
import type { EditorStore } from "~/editor/editor-store";

function createSessionFixture(fileName: string) {
  const contents = new Uint8Array([1, 2, 3]).buffer;
  const result = { fileName, contents };
  const fileHandle = {
    queryPermission: vi.fn(async () => "granted"),
    requestPermission: vi.fn(async () => {
      throw new DOMException("User activation is required", "SecurityError");
    }),
    getFile: async () => ({
      name: fileName,
      arrayBuffer: async () => contents,
    }),
  };
  const handle = fileHandle as unknown as FileSystemFileHandle;
  const handles = new Map<string, FileSystemFileHandle>();
  const names = new Map<string, string>();
  const storage = {
    loadFileHandle: async (key: string) => handles.get(key) ?? null,
    loadFileName: async (key: string) => names.get(key) ?? null,
    persistFileHandle: async (key: string, value: FileSystemFileHandle) => {
      handles.set(key, value);
    },
    persistFileName: async (key: string, value: string) => {
      names.set(key, value);
    },
    clearLastFile: async () => {
      handles.clear();
      names.clear();
    },
  };
  const levelFolder = {
    hasAccess: vi.fn(async () => false),
    ensureAccess: vi.fn(async () => {
      throw new DOMException("User activation is required", "SecurityError");
    }),
    getLevelFileHandle: vi.fn(async () => handle),
  };
  const store = { getState: () => ({ levelFolder }) } as unknown as EditorStore;
  return {
    handle,
    fileHandle,
    result,
    storage,
    levelFolder,
    newSession: () => new FileSession(store, storage),
  };
}

describe("FileSession.openLast", () => {
  beforeEach(() => {
    // Simulate startup without file picker support or a user gesture.
    vi.stubGlobal("window", {});
    vi.stubGlobal("indexedDB", {});
  });

  afterEach(() => vi.unstubAllGlobals());

  it("restores a remembered file, but keeps a new blank level on reopen", async () => {
    const { handle, fileHandle, result, levelFolder, newSession } =
      createSessionFixture("previous.lev");
    const session = newSession();
    await session.open(handle);
    levelFolder.hasAccess.mockResolvedValue(true);
    expect(await newSession().openLast()).toEqual(result);
    expect(fileHandle.queryPermission).toHaveBeenCalledWith({ mode: "read" });
    expect(fileHandle.requestPermission).not.toHaveBeenCalled();
    expect(levelFolder.ensureAccess).not.toHaveBeenCalled();
    expect(levelFolder.getLevelFileHandle).not.toHaveBeenCalled();

    await session.clear();
    expect(session.hasFile).toBe(false);
    expect(session.fileName).toBeUndefined();
    expect(await newSession().openLast()).toBe(false);
    expect(levelFolder.getLevelFileHandle).not.toHaveBeenCalled();

    await session.open(handle);
    expect(await newSession().openLast()).toEqual(result);
  });

  it("restores a remembered name from the folder without a permission prompt", async () => {
    const { result, storage, levelFolder, newSession } =
      createSessionFixture("last.lev");
    await storage.persistFileName("last-file-name", result.fileName);
    levelFolder.hasAccess.mockResolvedValue(true);
    const restored = newSession();

    expect(await restored.openLast()).toEqual(result);
    expect(restored.hasFile).toBe(true);
    expect(restored.fileName).toBe(result.fileName);
    expect(levelFolder.getLevelFileHandle).toHaveBeenCalledWith(
      result.fileName,
    );
    expect(levelFolder.ensureAccess).not.toHaveBeenCalled();

    // Folder restoration must persist the handle so that the next startup
    // still works even if folder access is no longer available.
    levelFolder.hasAccess.mockResolvedValue(false);
    expect(await newSession().openLast()).toEqual(result);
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
