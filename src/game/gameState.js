// -----------------------------------------------------------------------------
// GameState — tiny state machine for the playable game.
// -----------------------------------------------------------------------------
// Possible states: 'loading' | 'playing' | 'won' | 'lost' | 'error'
// 'won' and 'lost' come from `levelOutcome` in goal.js; 'error' means the level
// could not be loaded, with the message in `reason`.
// The sandbox does not use this machine — it lives in its own controller.
// -----------------------------------------------------------------------------

export function createGameState() {
  return { state: 'loading', reason: null };
}

export function setState(gs, next, reason = null) {
  gs.state = next;
  gs.reason = reason;
}
