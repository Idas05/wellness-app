import * as DocumentPicker from 'expo-document-picker';
import type { ByteSource } from './healthExport';

export type PickedHealthFile = { name: string; source: ByteSource; close(): void };

/** Opens the browser's file chooser. The file is read here in the browser and never uploaded. */
export async function pickHealthFile(): Promise<PickedHealthFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['.zip', '.xml', 'application/zip', 'text/xml'] });
  const file = res.canceled ? null : res.assets?.[0]?.file;
  if (!file) return null;
  return {
    name: file.name,
    source: {
      size: file.size,
      async read(offset, length) {
        return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
      },
    },
    close() {},
  };
}
