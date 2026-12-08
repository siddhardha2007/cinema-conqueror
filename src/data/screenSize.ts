/**
 * Screen size of a cinema hall. Nobody publishes screen dimensions, so this is an ESTIMATE
 * from what the listing tells us: big-format brands get a large screen, multiplex halls a smaller
 * one, and single-screen theatres a wide standard one. The 3D hall and its seat sightlines use it.
 */
export type ScreenSize = "compact" | "standard" | "large";

export const SCREEN_SIZES: Record<ScreenSize, { width: number; aspect: number; label: string }> = {
  compact:  { width: 14.5, aspect: 16 / 9, label: "Compact screen" },
  standard: { width: 17,   aspect: 16 / 9, label: "Standard screen" },
  large:    { width: 19.5, aspect: 1.85,   label: "Large screen" },
};

const LARGE = /imax|dolby cinema|p\[xl\]|\bpxl\b|onyx|luxe|4dx|screen x|giant|mega/i;
const MULTIPLEX = /pvr|inox|cinepolis|carnival|miraj|asian|multiplex|mall|gold class|lounge|mini|\bcinemas\b/i;

export function inferScreenSize(name: string, screens?: number): ScreenSize {
  if (LARGE.test(name)) return "large";
  if ((screens ?? 0) >= 4 || MULTIPLEX.test(name)) return "compact";
  return "standard";
}
