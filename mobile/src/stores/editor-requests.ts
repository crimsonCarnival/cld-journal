import { create } from 'zustand';

/**
 * Requests from screens on top of the editor back to it. The photo viewer's
 * "Show in text" sets the photo to scroll to; its Remove reports the removed
 * file so the editor drops the photo from the text. The editor acts and clears.
 */
type EditorRequests = {
  showInText: string | null;
  removed: string | null;
  requestShowInText: (attachmentId: string) => void;
  notifyRemoved: (attachmentId: string) => void;
  clear: () => void;
};

export const useEditorRequests = create<EditorRequests>((set) => ({
  showInText: null,
  removed: null,
  requestShowInText: (attachmentId) => set({ showInText: attachmentId }),
  notifyRemoved: (attachmentId) => set({ removed: attachmentId }),
  clear: () => set({ showInText: null, removed: null }),
}));
