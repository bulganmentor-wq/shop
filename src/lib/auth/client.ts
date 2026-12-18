"use client";

import { createAuthClient } from "@neon/auth/next";

/** Browser auth client; talks to /api/auth on the current origin. */
export const authClient = createAuthClient();
