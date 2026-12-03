import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import { runControlCommand } from "./control";
import type { Env } from "./index";

export class ControlfreakControl extends WorkflowEntrypoint<Env> {
  async run(event: WorkflowEvent<unknown>, step: WorkflowStep) {
    return step.do("controlfreak command", async () => {
      let input = event.payload;
      if (typeof input === "string") {
        try {
          input = JSON.parse(input);
        } catch {
          return { ok: false, code: "INVALID_COMMAND" };
        }
      }
      return runControlCommand(this.env.DB, input);
    });
  }
}
