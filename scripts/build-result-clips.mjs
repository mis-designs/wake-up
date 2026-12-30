// Local, one-time exports for the 140 CSS pixel result badge (up to 3x).
// Preserve the supplied frame rate, aspect ratio and original AAC stream.
import { mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import ffmpeg from "ffmpeg-static";

const root = new URL("../assets/videos/", import.meta.url);
const target = new URL("results-v1/", root);
await mkdir(target, { recursive: true });
for (const [source, name] of [["pial_vhai applauso.mp4","pass"], ["delusione.mp4","fail"]]) {
  execFileSync(process.env.FFMPEG_PATH || ffmpeg, [
    "-nostdin", "-v", "error", "-y", "-i", fileURLToPath(new URL(source, root)),
    "-map", "0:v:0", "-map", "0:a:0", "-map_metadata", "-1",
    "-vf", "scale=432:-2:flags=lanczos", "-pix_fmt", "yuv420p",
    "-c:v", "libx264", "-threads", "3", "-preset", "slow", "-crf", "21",
    "-c:a", "copy", "-movflags", "+faststart", fileURLToPath(new URL(name + ".mp4", target))
  ], { windowsHide: true });
}
