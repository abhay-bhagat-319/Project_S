import { shots } from "./timeline";
const s = (id: string) => shots.find((s) => s.id === id)!.start;
export const audioCues = [
  { frame: s("wake") + 65, type: "sweep", gain: 0.3 },
  { frame: s("auth") + 70, type: "click", gain: 0.5 },
  { frame: s("auth") + 185, type: "soft", gain: 0.25 },
  { frame: s("cascade") + 20, type: "sweep", gain: 0.35 },
  { frame: s("cascade") + 75, type: "sweep", gain: 0.28 },
  { frame: s("cascade") + 155, type: "sweep", gain: 0.3 },
  { frame: s("whatif") + 55, type: "click", gain: 0.6 },
  { frame: s("whatif") + 115, type: "click", gain: 0.6 },
  { frame: s("whatif") + 275, type: "click", gain: 0.65 },
  { frame: s("marks") + 75, type: "sweep", gain: 0.4 },
  { frame: s("export") + 95, type: "click", gain: 0.5 },
  { frame: s("export") + 225, type: "click", gain: 0.6 },
  { frame: s("identity") + 55, type: "sweep", gain: 0.38 },
  { frame: s("lockup") + 12, type: "soft", gain: 0.5 },
] as const;
export {FPS,TOTAL_FRAMES} from './timeline';
