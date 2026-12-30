import { useEffect, useState, useSyncExternalStore } from "react";
import { countdown } from "../examples/programs";
import { createPlayback } from "../playback/controller";

export function usePlayback() {
  const [controller] = useState(() => createPlayback(countdown));
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) controller.pause();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      controller.pause();
    };
  }, [controller]);

  return { controller, snapshot };
}
