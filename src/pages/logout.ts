import type { APIRoute } from "astro";
import { endUserSession } from "../lib/userAuth";

export const ALL: APIRoute = async ({ cookies, redirect }) => {
  endUserSession(cookies);
  return redirect("/", 303);
};
