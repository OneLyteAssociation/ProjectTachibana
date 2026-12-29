import { Download } from "lucide-react";
import { DESKTOP_DOWNLOAD_URL, isDesktopApp } from "../lib/desktop";

type DesktopDownloadProps = {
  className?: string;
  label?: string;
  iconOnly?: boolean;
  iconSize?: number;
};

// Link to the Windows desktop app. It is hidden inside the desktop app.
export function DesktopDownload({
  className = "btn",
  label = "Download desktop app",
  iconOnly = false,
  iconSize = 12,
}: DesktopDownloadProps) {
  if (isDesktopApp()) return null;
  const description = "Download the Project Tachibana desktop app for Windows";
  return (
    <a
      className={`desktop-download ${className}`}
      href={DESKTOP_DOWNLOAD_URL}
      target="_blank"
      rel="noreferrer"
      title={description}
      aria-label={description}
    >
      <Download size={iconSize} />
      {!iconOnly && <span>{label}</span>}
    </a>
  );
}
