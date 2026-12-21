import { ImageResponse } from "next/og";

export const alt = "DegreeBuddy: plan your degree, check every requirement";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OG() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 96px", background: "#14213d", color: "#fff" }}>
        <div style={{ display: "flex", alignItems: "flex-end", fontSize: 150, fontWeight: 700, letterSpacing: -4, lineHeight: 1 }}>
          <svg width="130" height="150" viewBox="13 8 42 48" style={{ marginRight: 8, marginBottom: 6 }}>
            <path d="M14 9H31a23 23 0 0 1 0 46H14Z" fill="#fff" />
            <path d="M27 46C27 38 41 41 41 33C41 26 29 28 30 21" fill="none" stroke="#14213d" strokeWidth="3.6" strokeLinecap="round" />
            <circle cx="27" cy="46" r="3.8" fill="#14213d" />
            <circle cx="30" cy="21" r="5.2" fill="#4b9cd3" />
          </svg>
          <span>egreeBuddy</span>
        </div>
        <div style={{ display: "flex", marginTop: 36, fontSize: 44, color: "#cbd5e1" }}>Plan your degree. Check every requirement.</div>
        <div style={{ display: "flex", marginTop: 44, height: 12, width: 520, background: "linear-gradient(90deg,#cc0000,#ffffff,#4b9cd3)" }} />
      </div>
    ),
    size,
  );
}
