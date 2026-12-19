// Cached versions may still POST study events. Retire this route explicitly
// so they cannot write to the old database or treat the failure as temporary.
export default function deviceOnly(_req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(410).json({ error: "device_only" });
}
