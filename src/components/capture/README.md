# `components/capture/` — QuickCapture

**The friction-critical path.** The whole project exists because a
higher-friction version of this protocol was abandoned the day it was written.

- Not a route — a global sheet/modal, reachable by keyboard shortcut **from every
  page** and by a persistent button.
- Opens in **under 150 ms** from keypress.
- Since ADR-0004 it **is the gate**: it renders `GateForm` in new-task mode, and
  the task is created inside the start transaction. Do not add required fields.
- Since ADR-0008 there is **no Topic field**. A task is only its `what`;
  classification lives in the architect's own backlog tool.
