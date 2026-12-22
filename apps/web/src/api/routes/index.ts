import { http } from "@/utils/http";
import type { AsyncRoutesResult } from "./schema";

export const getAsyncRoutes = () => {
  return http.request<AsyncRoutesResult>("get", "/api/get-async-routes");
};
