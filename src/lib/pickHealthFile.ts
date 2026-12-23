import * as DocumentPicker from 'expo-document-picker';
import { File, FileMode } from 'expo-file-system';
import type { ByteSource } from './healthExport';

export type PickedHealthFile = { name: string; source: ByteSource; close(): void };

/** Lets you pick export.zip (or export.xml) from Files, and reads it in pieces. */
export async function pickHealthFile(): Promise<PickedHealthFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'text/xml', 'application/xml', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const file = new File(asset.uri);
  const handle = file.open(FileMode.ReadOnly);
  const size = handle.size ?? file.size ?? asset.size ?? 0;
  return {
    name: asset.name,
    source: {
      size,
      async read(offset, length) {
        handle.offset = offset;
        return handle.readBytes(length);
      },
    },
    close() {
      handle.close();
      // The picker made a copy in the cache; big exports shouldn't linger there.
      try {
        file.delete();
      } catch {}
    },
  };
}
