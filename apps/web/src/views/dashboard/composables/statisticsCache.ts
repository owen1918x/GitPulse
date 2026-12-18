// Navigation can reuse a snapshot briefly. Every key includes the workspace revision,
// so a sync or settings change always reads fresh data.
export const statisticsCache = {
  staleTime: 30000,
  gcTime: 45000,
  refetchOnWindowFocus: false,
};
