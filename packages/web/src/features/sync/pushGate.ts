export type PushGateState = {
  inFlight: boolean;
  dirty: boolean;
};

export function noteLocalEdit(state: PushGateState): PushGateState {
  return { ...state, dirty: true };
}

export function beginPush(
  state: PushGateState,
): { ok: true; next: PushGateState } | { ok: false; next: PushGateState } {
  if (state.inFlight) {
    return { ok: false, next: { ...state, dirty: true } };
  }
  return { ok: true, next: { inFlight: true, dirty: false } };
}

export function endPush(
  state: PushGateState,
  succeeded: boolean,
): { retry: boolean; next: PushGateState } {
  const next: PushGateState = {
    inFlight: false,
    dirty: succeeded ? state.dirty : true,
  };
  return { retry: next.dirty, next };
}
