import { invoke } from "@tauri-apps/api/core";

export interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

export const readFile = (path: string) => invoke<string>("read_file", { path });
export const writeFile = (path: string, contents: string) => invoke<void>("write_file", { path, contents });
export const readImageDataUrl = (path: string, doc: string) => invoke<string>("read_image_data_url", { path, doc });
export const pickOpenFile = () => invoke<string | null>("pick_open_file");
export const pickOpenFolder = () => invoke<string | null>("pick_open_folder");
export const pickSaveFile = (defaultPath: string, filterName: string, extensions: string[]) =>
  invoke<string | null>("pick_save_file", { defaultPath, filterName, extensions });
export const listDir = (path: string) => invoke<DirEntry[]>("list_dir", { path });
export const walkFiles = (root: string) => invoke<DirEntry[]>("walk_files", { root });
export const createFile = (path: string) => invoke<void>("create_file", { path });
export const createDir = (path: string) => invoke<void>("create_dir", { path });
export const renamePath = (from: string, to: string) => invoke<void>("rename_path", { from, to });
export const deletePath = (path: string) => invoke<void>("delete_path", { path });
export const fileMtime = (path: string) => invoke<number | null>("file_mtime", { path });
export const openDocumentWindow = (path: string) => invoke<void>("open_document_window", { path });
