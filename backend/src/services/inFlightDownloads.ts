/**
 * The download jobs this process holds in its acquisition queue or is fetching from Soulseek right now.
 * Such a job stays "pending" in the database for as long as it runs, and the waiting-jobs check used to
 * fail it after ten minutes as "never started". In memory on purpose: after a restart nothing is in flight.
 */
export const inFlightDownloads = new Set<string>();
