/**
 * Whether the drive says a file is gone (404 on its first byte): a file that did not come and an unreadable format give
 * the media element the same error. A failure of the space, the session or the network says nothing of the file.
 */
export async function fileGone(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(10_000) });
    void res.body?.cancel();
    return res.status === 404;
  } catch {
    return false;
  }
}
