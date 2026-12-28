import { VideoVisibility } from '@/lib/videoVisibility';
import { useEffect, useRef, useState, type ReactNode } from 'react';

// Admit a new embed only when over half the viewport is visible. Keep the
// current instance while scrolling so the media clock is not reset.
export function VideoViewport({ source, children }: { source: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [admitted, setAdmitted] = useState('');

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    let ratio = 0;
    const update = () => setVisible(!document.hidden && ratio >= 0.51);
    const observer = new IntersectionObserver(entries => {
      ratio = entries[entries.length - 1].intersectionRatio;
      update();
    }, { threshold: 0.51 });
    observer.observe(node);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (visible) setAdmitted(source);
    else if (source !== admitted) setAdmitted('');
  }, [visible, source, admitted]);

  return (
    <div ref={box} className="relative mx-auto mb-7 w-full min-w-[200px] h-[200px] shrink-0">
      <VideoVisibility.Provider value={visible}>
        {visible || admitted === source ? children : null}
      </VideoVisibility.Provider>
    </div>
  );
}
