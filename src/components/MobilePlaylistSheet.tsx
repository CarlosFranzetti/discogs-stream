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

export function MobilePlaylistSheet({ isOpen, onClose, ...panel }: MobilePlaylistSheetProps) {
  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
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
          onClose={onClose}
          renderTitle={(children, className) => <SheetTitle className={className}>{children}</SheetTitle>}
        />
      </SheetContent>
    </Sheet>
  );
}
