import { z } from "zod";
import type { TaskRegistry } from "./index.ts";

/** Harmless versioned example; application tasks must enforce their own business idempotency. */
export const exampleTasks: TaskRegistry = {
  "example.v1": {
    schema: z.object({ message: z.string().max(200) }).strict(),
    run: async (_payload, signal) => {
      signal.throwIfAborted();
    }
  }
};
