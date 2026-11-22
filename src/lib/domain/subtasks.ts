/** BUG-02: hours of the task's estimate left uncovered by its first subtask (0.25 h steps, never negative). */
export function remainderAfterFirstSubtask(parentEstimateHours: number, subtaskHours: number) {
  return Math.max(0, Math.round((parentEstimateHours - subtaskHours) * 4) / 4);
}
