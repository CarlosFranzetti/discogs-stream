import { useCallback, useRef, type ReactNode } from 'react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { PlaylistPanel, type PlaylistPanelProps } from './playlist/PlaylistPanel';

/**
 * The phone's slide-in playlist panel: a Radix sheet around PlaylistPanel.
 * The panel itself lives in `playlist/PlaylistPanel.tsx` so the desktop
 * workspace can dock the same thing as permanent panes.
 */
type MobilePlaylistSheetProps = Omit<PlaylistPanelProps, 'variant' | 'renderTitle' | 'isOpen' | 'onClose'> & {
  isOpen: boolean;
  onClose: () => void;
};

// Module-level so PlaylistPanel (memoised) never sees a new function from here.
const renderSheetTitle = (children: ReactNode, className: string) => (
  <SheetTitle className={className}>{children}</SheetTitle>
);

export function MobilePlaylistSheet({ isOpen, onClose, ...panel }: MobilePlaylistSheetProps) {
  // Stable identity even when the parent passes a fresh onClose every render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const handleClose = useCallback(() => { onCloseRef.current(); }, []);
  const handleOpenChange = useCallback((open: boolean) => { if (!open) onCloseRef.current(); }, []);

  return (
    <Sheet open={isOpen} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        className="w-[320px] sm:w-[380px] p-0 flex flex-col"
        onOpenAutoFocus={(e) => e.preventDefault()}
        aria-describedby={undefined}
      >
        <PlaylistPanel
          {...panel}
          variant="sheet"
          isOpen={isOpen}
          onClose={handleClose}
          renderTitle={renderSheetTitle}
        />
      </SheetContent>
    </Sheet>
  );
}
