type Props = {
  path: string;
  src: string;
};

// A read-only view for PNG and JPEG files in the workspace. The browser loads
// the picture from its own same-origin URL, outside the text buffers.
export function AssetPreview({ path, src }: Props) {
  const name = path.split("/").pop() ?? path;
  return (
    <div className="asset-preview">
      <figure>
        <img src={src} alt={name} />
        <figcaption>{path}</figcaption>
      </figure>
    </div>
  );
}
