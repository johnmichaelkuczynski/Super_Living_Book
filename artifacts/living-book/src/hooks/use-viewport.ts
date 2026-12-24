import { useEffect, useState } from 'react';

function measure() {
  const vv = window.visualViewport;
  const height = vv?.height ?? window.innerHeight;
  return {
    width: window.innerWidth,
    height,
    /** Space taken at the bottom by an on-screen keyboard. */
    bottomInset: Math.max(0, window.innerHeight - height - (vv?.offsetTop ?? 0)),
    isPhone: window.innerWidth < 768,
  };
}

export function useViewport() {
  const [viewport, setViewport] = useState(measure);
  useEffect(() => {
    const update = () => setViewport(measure());
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);
  return viewport;
}
