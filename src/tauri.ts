import { invoke } from "@tauri-apps/api/core";

export interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

export const readFile = (path: string) => invoke<string>("read_file", { path });
export const writeFile = (path: string, contents: string) => invoke<void>("write_file", { path, contents });
export const readImageDataUrl = (path: string) => invoke<string>("read_image_data_url", { path });
export const listDir = (path: string) => invoke<DirEntry[]>("list_dir", { path });
export const walkFiles = (root: string) => invoke<DirEntry[]>("walk_files", { root });
export const createFile = (path: string) => invoke<void>("create_file", { path });
export const createDir = (path: string) => invoke<void>("create_dir", { path });
export const renamePath = (from: string, to: string) => invoke<void>("rename_path", { from, to });
export const deletePath = (path: string) => invoke<void>("delete_path", { path });
export const fileMtime = (path: string) => invoke<number | null>("file_mtime", { path });
export const openDocumentWindow = (path: string) => invoke<void>("open_document_window", { path });
