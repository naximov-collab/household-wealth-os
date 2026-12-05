import { describe, expect, it } from "vitest";
import { beginPush, endPush, noteLocalEdit, type PushGateState } from "./pushGate";

const idle: PushGateState = { inFlight: false, dirty: false };

describe("pushGate", () => {
  it("refuses a second push and keeps the work marked dirty", () => {
    const started = beginPush(idle);
    expect(started.ok).toBe(true);
    const overlapped = beginPush(started.next);
    expect(overlapped.ok).toBe(false);
    expect(overlapped.next.dirty).toBe(true);
  });

  it("retries after an in-flight push if something was edited", () => {
    let state = beginPush(idle).next;
    state = noteLocalEdit(state);
    const done = endPush(state, true);
    expect(done.retry).toBe(true);
    expect(done.next.inFlight).toBe(false);
    expect(done.next.dirty).toBe(true);
  });

  it("retries after a failed push even with no extra edit", () => {
    const started = beginPush(idle);
    const done = endPush(started.next, false);
    expect(done.retry).toBe(true);
    expect(done.next.dirty).toBe(true);
  });

  it("does not retry a clean successful push", () => {
    const started = beginPush(idle);
    const done = endPush(started.next, true);
    expect(done.retry).toBe(false);
    expect(done.next.dirty).toBe(false);
  });
});
