// Raw modules and built chunks share this directory at both deployment bases.
export const editorAsset = (path) => new URL(path, import.meta.url).href;
