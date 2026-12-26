import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import { generateAndSaveBrief } from "./brief";
import { runControlCommand } from "./control";
import { sendTestScheduledBrief } from "./push";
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
      if (
        input &&
        typeof input === "object" &&
        (input as { action?: unknown }).action === "brief_test"
      ) {
        const period = (input as { period?: unknown }).period;
        if (period === "morning" || period === "evening") {
          return sendTestScheduledBrief(this.env, period);
        }
        return { ok: false, code: "INVALID_COMMAND" };
      }
      if (
        input &&
        typeof input === "object" &&
        (input as { action?: unknown }).action === "brief_generate"
      ) {
        const period = (input as { period?: unknown }).period;
        if (period === "morning" || period === "evening") {
          return generateAndSaveBrief(this.env, period);
        }
        return { ok: false, code: "INVALID_COMMAND" };
      }
      return runControlCommand(this.env.DB, input);
    });
  }
}
