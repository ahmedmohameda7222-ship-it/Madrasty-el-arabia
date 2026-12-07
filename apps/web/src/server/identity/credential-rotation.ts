/** Ordering boundary for a credential update across two independent systems.
 * No credential values enter this helper; the caller owns proof and cleanup. */
export async function rotateCredential(operations:{
  cutoff:()=>Promise<unknown>;
  update:()=>Promise<unknown>;
  revoke:()=>Promise<unknown>;
}) {
  await operations.cutoff();
  try {
    await operations.update();
  } finally {
    // A provider timeout can occur after the password was actually changed.
    // Invalidate sessions created during the attempt even without a response.
    try {
      await operations.cutoff();
    } finally {
      await operations.revoke();
    }
  }
}
