// The townspeople as the fares' passengers (fares.ts Riders): somebody from the crowd waits by the road, climbs into
// the keke, rides and gets out. crowd.ts does the walking, climbing and sitting; this only maps a fare's rider id to
// a townsperson.
import type { Crowd } from './crowd.ts';
import type { Riders } from './fares.ts';
import type { Seat } from './seating.ts';

/** `female(model)` says which of the crowd's bodies are women's (crowdView.ts CROWD_MODELS), for the names. */
export function crowdRiders(crowd: Crowd, female: (model: number) => boolean): Riders {
  const agent = (id: number) => crowd.agents.find((a) => a.id === id) ?? null;
  return {
    wait(x, z, faceX, faceZ, wantFemale) {
      const a = crowd.placeWaiting(x, z, faceX, faceZ, wantFemale === undefined ? undefined : (m) => female(m) === wantFemale);
      return a ? { id: a.id, female: female(a.model) } : null;
    },
    where(id) {
      const a = agent(id);
      return a ? { x: a.x, z: a.z } : null;
    },
    board(id, seat: Seat) {
      const a = agent(id);
      return !!a && crowd.boardSeat(a, seat);
    },
    seated(id) {
      return agent(id)?.state === 'seated';
    },
    alight(id) {
      const a = agent(id);
      if (a) crowd.leaveSeat(a);
    },
    standing(id) {
      const a = agent(id);
      return !!a && a.state === 'wait' && !a.seat;
    },
    release(id) {
      const a = agent(id);
      if (a) crowd.release(a);
    },
  };
}
