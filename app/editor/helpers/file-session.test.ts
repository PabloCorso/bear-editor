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
});
