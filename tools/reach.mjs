/* reach -- how far the stairs are, per route.
 *   node tools/reach.mjs <first> <n> [depth]
 * For each route first..first+n-1, a breadth-first walk from its start point
 * to the nearest shelved room on another floor (">depth" if none is found),
 * and the distances of the nearest shelved rooms on the starting floor. This
 * is what picked the "far-stair" routes of the route task (5-7 walks). */
import * as R from "../core/babel-run.mjs";
const first = +process.argv[2], n = +process.argv[3], D = +(process.argv[4] ?? 9);
for (let k = first; k < first + n; k++){
  const at = R.startPoint(k);
  let frontier = [R.initialState({ ...at, budget: 1000 })];
  const seen = new Map([[`${at.q},${at.r},${at.floor}`, 0]]);
  let other = null, same = [], d = 0;
  const shelved = s => R.actions(s).some(a => a.kind === "pull");
  if (shelved(frontier[0])) same.push(0);
  while (frontier.length && d < D && other === null){
    d++; const next = [];
    for (const s of frontier) for (const a of R.actions(s)){
      if (a.kind !== "walk") continue;
      const t = R.apply(s, a); if (t.refused) continue;
      const key = `${t.at.q},${t.at.r},${t.at.floor}`;
      if (seen.has(key)) continue; seen.set(key, d); next.push(t);
      if (shelved(t)){ if (t.at.floor !== at.floor){ other ??= d; } else same.push(d); }
    }
    frontier = next;
  }
  console.log(k, `start floor ${at.floor}`, `other-floor shelves at ${other ?? ">" + D} walks`, `same-floor shelved rooms at [${same.slice(0, 5)}]`);
}
