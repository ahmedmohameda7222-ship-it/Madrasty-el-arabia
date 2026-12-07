import { NextResponse } from "next/server";
import { passwordChangeInput } from "@madrasty/contracts";
import { api, readJson } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
import { clearWebSession, requestCredential } from "@/server/identity/session";
import { changeOwnPassword } from "@/server/identity/password-change";

export const POST = api(async (request, ctx) => {
  const actor = await requireActor(request, ctx);
  const input = await readJson(request, passwordChangeInput);
  const credential = requestCredential(request);
  await changeOwnPassword(request, credential.token, actor.persona, input.currentPassword, input.newPassword);
  const response = new NextResponse(null, { status: 204 });
  return credential.kind === "web" ? clearWebSession(response) : response;
});
