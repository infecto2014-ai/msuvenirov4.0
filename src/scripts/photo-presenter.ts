// Each selection starts with its own cached thumbnail. A late download can
// upgrade only that selection, even after rapid navigation or a failed request.
export function photoPresenter(template: HTMLImageElement) {
  let visible = template;
  return (thumb: HTMLImageElement, url: string) => {
    const image = template.cloneNode(false) as HTMLImageElement;
    image.alt = thumb.alt;
    image.width = Number(thumb.getAttribute('width')) || thumb.naturalWidth;
    image.height = Number(thumb.getAttribute('height')) || thumb.naturalHeight;
    image.src = thumb.currentSrc || thumb.src;
    visible.replaceWith(image);
    visible = image;
    if (image.src !== url) {
      const original = new Image();
      original.src = url;
      original.decode().then(() => {
        if (image === visible) image.src = url;
      }).catch(() => { /* Keep the selected preview when the original is unavailable. */ });
    }
    return image;
  };
}
