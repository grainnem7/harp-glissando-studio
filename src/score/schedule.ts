/**
 * Whether one foot (or, on a lever harp, one hand) can get through the changes
 * asked of it. Each change can be made only once its string has last been
 * played, and must be made by the time the string is wanted again; the foot
 * does one at a time, and needs longer to get to a different pedal than to
 * move the one it is resting on.
 *
 * A harpist takes the changes in whatever order works: a pedal that has been
 * free for bars is moved first, out of the way of one that will be free only
 * at the last moment. So the changes are not simply taken in the order they
 * are needed; where several compete, every order is tried.
 *
 * A hand that flips levers also has notes to play. It can be told when it is
 * free (`rests`): then each change has to fit, whole, inside one of those rests.
 */

export interface Job {
  /** When the string was last played: the change cannot start before. Seconds. */
  release: number
  /** When the string is wanted in its new position. Seconds. */
  deadline: number
  /** Which pedal or lever, to tell a second move of the same one from a move elsewhere. */
  key: number
}

/** A stretch of time, in seconds, from one moment to another. */
export type Rest = [from: number, to: number]

const EPS = 1e-6
/** The most changes competing for one foot that are tried in every order. */
const EVERY_ORDER = 6

/**
 * For each job: whether it cannot be done in time (`late`), and when it is
 * done; and the order in which the jobs are taken. `own` is the seconds a
 * change takes once its string is free; `apart` the seconds from finishing
 * one change to finishing the next on a different pedal. `rests`, if given,
 * are the only stretches in which a change can be made, in order of time.
 */
export function schedule(
  jobs: Job[],
  own: number,
  apart: number,
  freeFrom = -Infinity,
  rests?: Rest[]
): { late: boolean[]; done: number[]; order: number[] } {
  const late = jobs.map(() => false)
  const done = jobs.map(() => -Infinity)
  const taken: number[] = []
  const byRelease = jobs.map((_, index) => index).sort((a, b) => jobs[a].release - jobs[b].release || jobs[a].deadline - jobs[b].deadline)

  /** When a change is finished that can be begun at a given moment: at once, or in the first rest with room for it. */
  const fit = (begin: number): number => {
    if (!rests) return begin + own
    // The first rest that ends late enough to hold the change
    let low = 0
    let high = rests.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (rests[middle][1] < begin + own - EPS) low = middle + 1
      else high = middle
    }
    for (let i = low; i < rests.length; i++) {
      const start = Math.max(begin, rests[i][0])
      if (rests[i][1] - start >= own - EPS) return start + own
    }
    return Infinity
  }
  /** When a job is finished, by a foot that finished its last change at `from` on the pedal `key`. */
  const finishOf = (job: Job, from: number, key: number) => fit(Math.max(job.release, from + (job.key === key ? own : apart) - own))

  /** Work through some jobs in a given order; returns how many are late and when the last is done. */
  const run = (order: number[], from: number, note: boolean): [number, number] => {
    let free = from
    let key = -1
    let missed = 0
    for (const index of order) {
      const job = jobs[index]
      const finish = finishOf(job, free, key)
      const isLate = finish > job.deadline + EPS
      if (isLate) missed++
      // A change that cannot be made in time is taken to be made, somehow, by the time it is needed:
      // but that does not give the foot back the time it has spent on the changes before it
      free = Math.max(free, Math.min(finish, job.deadline))
      key = job.key
      if (note) {
        late[index] = isLate
        done[index] = free
        taken.push(index)
      }
    }
    return [missed, free]
  }

  let free = freeFrom
  let at = 0
  while (at < byRelease.length) {
    // Jobs compete while one could still be in hand when the next becomes possible
    const cluster = [byRelease[at++]]
    let horizon = jobs[cluster[0]].deadline
    while (at < byRelease.length && jobs[byRelease[at]].release + own < horizon + apart - EPS) {
      horizon = Math.max(horizon, jobs[byRelease[at]].deadline)
      cluster.push(byRelease[at++])
    }

    let best = cluster
    if (cluster.length > 1) {
      const byDeadline = [...cluster].sort((a, b) => jobs[a].deadline - jobs[b].deadline || jobs[a].release - jobs[b].release)
      let [fewest, earliest] = run(byDeadline, free, false)
      best = byDeadline
      const consider = (order: number[]) => {
        const [missed, finished] = run(order, free, false)
        if (missed < fewest || (missed === fewest && finished < earliest - EPS)) {
          fewest = missed
          earliest = finished
          best = order.slice()
        }
      }
      consider(cluster)
      // A change with no time for it at all is late in any order: no order can do better than those
      const noTime = cluster.map(index => jobs[index].release + own > jobs[index].deadline + EPS)
      const hopeless = noTime.filter(Boolean).length
      if (fewest > hopeless && cluster.length <= EVERY_ORDER) {
        const order: number[] = []
        const used = cluster.map(() => false)
        // Each order is built up a change at a time, and given up as soon as it is plain that it
        // cannot do better than the best found: by the changes already late in it, and those
        // still to come that are late in any order. `from` and `key` are where the foot is and
        // which pedal it is on; `missed`, how many are late so far; `left`, how many of the
        // hopeless ones are still to come.
        const permute = (from: number, key: number, missed: number, left: number) => {
          if (fewest === hopeless || missed + left > fewest) return
          if (order.length === cluster.length) {
            if (missed < fewest || (missed === fewest && from < earliest - EPS)) {
              fewest = missed
              earliest = from
              best = order.slice()
            }
            return
          }
          for (let i = 0; i < cluster.length; i++) {
            if (used[i]) continue
            const job = jobs[cluster[i]]
            const finish = finishOf(job, from, key)
            used[i] = true
            order.push(cluster[i])
            permute(Math.max(from, Math.min(finish, job.deadline)), job.key, missed + (finish > job.deadline + EPS ? 1 : 0), left - (noTime[i] ? 1 : 0))
            order.pop()
            used[i] = false
          }
        }
        permute(free, -1, 0, hopeless)
      }
    }
    free = run(best, free, true)[1]
  }
  return { late, done, order: taken }
}
