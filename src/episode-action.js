// The supervised target is the next applied controller setpoint. Keep URDF joint
// observations separate: inverse kinematics can lag the commanded tool motion.
export function nextAction(previous, current) {
  if (!current || previous.segment !== current.segment || previous.case_id !== current.case_id || previous.view !== current.view ||
      previous.paused || current.paused || current.slot !== previous.slot+1 || current.sim_s < previous.sim_s) return null;
  const command = side => [...current[side].target_m, ...current[side].wrist_rad, current[side].jaw_open];
  return {dt_s:(current.t_ms-previous.t_ms)/1000, arms:[...command('left'), ...command('right')],
    scope:[...current.scope.command], scope_follow:current.scope.follow};
}
